import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import {
  llmMultiPlatformResponseSchema,
  llmVariantsResponseSchema,
  platformContentSchema,
  type CaptionVariantDTO,
  type Platform,
  type ValidationResult,
} from '@postpilot/shared';
import { ExternalServiceError } from '../lib/errors.js';
import { validateContentClaims } from './claimsValidatorService.js';
import { defaultLlmClient, generateValidatedJson, type LlmClient } from './llmClient.js';

export interface GeneratePostInput {
  businessName: string;
  industry: string;
  description: string;
  topic: string;
  targetAudience: string;
  tone: string;
  platforms: Platform[];
}

export interface GeneratedPlatformDraft {
  platform: Platform;
  caption: string;
  hashtags: string[];
  cta: string;
  prompt: string;
  model: string;
  validationResult: ValidationResult;
}

const MAX_AUTO_REVISE_LOOPS = 2;

const GenerationState = Annotation.Root({
  input: Annotation<GeneratePostInput>,
  drafts: Annotation<Partial<Record<Platform, { caption: string; hashtags: string[]; cta: string }>>>,
  validations: Annotation<Partial<Record<Platform, ValidationResult>>>,
  prompt: Annotation<string>,
  model: Annotation<string>,
  loopCount: Annotation<number>,
});

function buildGeneratePrompts(input: GeneratePostInput) {
  const systemPrompt = `You are an expert social media strategist creating compliant, high-converting posts.
Rules:
- Generate tailored copy ONLY for the requested platforms: ${input.platforms.join(', ')}.
- FACEBOOK (if requested): longer, engaging storytelling copy (2-3 short paragraphs), fewer hashtags (5-7 hashtags), clear CTA.
- INSTAGRAM (if requested): punchier visual-first copy with relevant emojis, under 2,200 characters, more hashtags (10-15 hashtags), clear CTA.
- CRITICAL COMPLIANCE: Only state facts, awards, certifications, statistics, or guarantees explicitly supported by the business description. Never invent percentages, medical claims, "#1" claims, or fake scarcity.
- Return ONLY a JSON object with keys matching the requested platforms ("FACEBOOK" and/or "INSTAGRAM"), each containing:
  {
    "caption": string,
    "hashtags": string[] (5 to 15 hashtags starting with #),
    "cta": string
  }`;

  const userPrompt = `Business Name: ${input.businessName}
Industry: ${input.industry}
Business Description: ${input.description}
Topic: ${input.topic}
Target Audience: ${input.targetAudience}
Tone: ${input.tone}
Platforms: ${input.platforms.join(', ')}`;

  return { systemPrompt, userPrompt };
}

export async function orchestratePostGeneration(
  input: GeneratePostInput,
  llmClient: LlmClient = defaultLlmClient,
): Promise<GeneratedPlatformDraft[]> {
  const { systemPrompt, userPrompt } = buildGeneratePrompts(input);

  const graph = new StateGraph(GenerationState)
    .addNode('generate', async (state) => {
      const { data, model } = await generateValidatedJson(
        llmClient,
        systemPrompt,
        userPrompt,
        llmMultiPlatformResponseSchema,
      );

      for (const platform of state.input.platforms) {
        if (!data[platform]) {
          throw new ExternalServiceError(
            `AI response omitted content for ${platform}. Please retry.`,
          );
        }
      }

      return {
        drafts: data,
        prompt: userPrompt,
        model,
        loopCount: 0,
      };
    })
    .addNode('validate', async (state) => {
      const validations: Partial<Record<Platform, ValidationResult>> = {};
      for (const platform of state.input.platforms) {
        const draft = state.drafts[platform]!;
        validations[platform] = await validateContentClaims({
          caption: draft.caption,
          hashtags: draft.hashtags,
          cta: draft.cta,
          businessName: state.input.businessName,
          industry: state.input.industry,
          businessDescription: state.input.description,
          llmClient,
        });
      }
      return { validations };
    })
    .addNode('auto_revise', async (state) => {
      const flaggedDetails = state.input.platforms
        .flatMap((platform) => {
          const val = state.validations[platform];
          if (!val || !val.blocked) return [];
          return val.flags
            .filter((f) => f.severity === 'high')
            .map((f) => `[${platform}] "${f.claim}": ${f.reason}`);
        })
        .join('\n');

      const revisePrompt = `${userPrompt}

Current Drafts:
${JSON.stringify(state.drafts, null, 2)}

Compliance Audit Found High-Severity Unsupported Claims:
${flaggedDetails}

Rewrite the flagged copy to remove every unsupported or guaranteed claim while preserving the business facts, tone, and platform formatting rules.`;

      const { data, model } = await generateValidatedJson(
        llmClient,
        systemPrompt,
        revisePrompt,
        llmMultiPlatformResponseSchema,
      );

      for (const platform of state.input.platforms) {
        if (!data[platform]) {
          throw new ExternalServiceError(
            `AI revision omitted content for ${platform}. Please retry.`,
          );
        }
      }

      return {
        drafts: data,
        model,
        loopCount: state.loopCount + 1,
      };
    })
    .addEdge(START, 'generate')
    .addEdge('generate', 'validate')
    .addConditionalEdges('validate', (state) => {
      const hasBlocked = state.input.platforms.some(
        (p) => state.validations[p]?.blocked === true,
      );
      if (hasBlocked && state.loopCount < MAX_AUTO_REVISE_LOOPS) {
        return 'auto_revise';
      }
      return END;
    })
    .addEdge('auto_revise', 'validate')
    .compile();

  const finalState = await graph.invoke({
    input,
    drafts: {},
    validations: {},
    prompt: userPrompt,
    model: llmClient.model,
    loopCount: 0,
  });

  return input.platforms.map((platform) => {
    const draft = finalState.drafts[platform]!;
    const validationResult = finalState.validations[platform]!;
    return {
      platform,
      caption: draft.caption,
      hashtags: draft.hashtags,
      cta: draft.cta,
      prompt: finalState.prompt,
      model: finalState.model,
      validationResult,
    };
  });
}

export async function regeneratePlatformField(
  params: {
    businessName: string;
    industry: string;
    description: string;
    topic: string;
    targetAudience: string;
    tone: string;
    platform: Platform;
    scope: 'all' | 'caption' | 'hashtags' | 'cta';
    instruction?: string;
    current: { caption: string; hashtags: string[]; cta: string };
  },
  llmClient: LlmClient = defaultLlmClient,
): Promise<{
  caption: string;
  hashtags: string[];
  cta: string;
  prompt: string;
  model: string;
  validationResult: ValidationResult;
}> {
  const systemPrompt = `You are an expert social media editor regenerating a ${params.platform} post.
Return ONLY valid JSON:
{
  "caption": string,
  "hashtags": string[] (5-15 tags starting with #),
  "cta": string
}
Only modify the requested scope (${params.scope}); keep the other fields identical unless scope is "all".
Never fabricate statistics, medical cures, guarantees, or awards not in the business description.`;

  const userPrompt = `Business: ${params.businessName} (${params.industry})
Description: ${params.description}
Topic: ${params.topic}
Target Audience: ${params.targetAudience}
Tone: ${params.tone}
Platform: ${params.platform}
Scope to regenerate: ${params.scope}
User instruction: ${params.instruction || 'Improve engagement and clarity while staying factual.'}

Current Content:
${JSON.stringify(params.current, null, 2)}`;

  const { data, model } = await generateValidatedJson(
    llmClient,
    systemPrompt,
    userPrompt,
    platformContentSchema,
  );

  const merged = {
    caption: params.scope === 'all' || params.scope === 'caption' ? data.caption : params.current.caption,
    hashtags:
      params.scope === 'all' || params.scope === 'hashtags' ? data.hashtags : params.current.hashtags,
    cta: params.scope === 'all' || params.scope === 'cta' ? data.cta : params.current.cta,
  };

  const validationResult = await validateContentClaims({
    caption: merged.caption,
    hashtags: merged.hashtags,
    cta: merged.cta,
    businessName: params.businessName,
    industry: params.industry,
    businessDescription: params.description,
    llmClient,
  });

  return {
    ...merged,
    prompt: userPrompt,
    model,
    validationResult,
  };
}

export async function generateCaptionVariants(
  params: {
    businessName: string;
    industry: string;
    description: string;
    topic: string;
    targetAudience: string;
    tone: string;
    platform: Platform;
    count: number;
    hashtags: string[];
  },
  llmClient: LlmClient = defaultLlmClient,
): Promise<{ variants: CaptionVariantDTO[]; model: string }> {
  const systemPrompt = `You are a senior social media copywriter generating ${params.count} distinct A/B/C caption options for ${params.platform}.
Return ONLY valid JSON:
{
  "variants": [
    {
      "angle": "short 2-3 word angle name (e.g., Storytelling, Benefit-Led, Question Hook)",
      "caption": "platform-tailored caption",
      "cta": "short call to action"
    }
  ]
}
Provide ${params.count} genuinely different angles. Respect ${
    params.platform === 'INSTAGRAM' ? 'Instagram limit (<2,200 chars, visual + emojis)' : 'Facebook storytelling style'
  }. Never invent statistics, guarantees, cures, or awards not in the business description.`;

  const userPrompt = `Business: ${params.businessName} (${params.industry})
Description: ${params.description}
Topic: ${params.topic}
Target Audience: ${params.targetAudience}
Tone: ${params.tone}
Platform: ${params.platform}
Count: ${params.count}`;

  const { data, model } = await generateValidatedJson(
    llmClient,
    systemPrompt,
    userPrompt,
    llmVariantsResponseSchema,
  );

  const variants: CaptionVariantDTO[] = [];
  for (const v of data.variants) {
    const validationResult = await validateContentClaims({
      caption: v.caption,
      hashtags: params.hashtags,
      cta: v.cta,
      businessName: params.businessName,
      industry: params.industry,
      businessDescription: params.description,
      llmClient,
    });
    variants.push({
      angle: v.angle,
      caption: v.caption,
      cta: v.cta,
      validationResult,
    });
  }

  return { variants, model };
}
