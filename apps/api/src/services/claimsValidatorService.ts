import {
  buildValidationSummary,
  llmClaimListSchema,
  mergeValidationFlags,
  runRuleBasedClaimsValidation,
  type ClaimFlag,
  type ValidationResult,
} from '@postpilot/shared';
import { logger } from '../lib/logger.js';
import { defaultLlmClient, generateValidatedJson, type LlmClient } from './llmClient.js';

export interface ValidateClaimsInput {
  caption: string;
  hashtags: string[];
  cta: string;
  businessName: string;
  industry: string;
  businessDescription: string;
  llmClient?: LlmClient;
}

const VALIDATOR_SYSTEM_PROMPT = `You are a strict marketing compliance and factual claims reviewer.
Check whether the social media copy contains any factual, statistical, medical, financial, award, certification, testimonial, or guarantee claims that are NOT explicitly supported by the provided business details.
Return ONLY valid JSON matching:
{
  "claims": [
    {
      "claim": "exact substring from the post",
      "reason": "why it is unsupported or risky",
      "severity": "high" | "medium" | "low"
    }
  ]
}
If all claims are supported or purely subjective/brand-appropriate, return {"claims": []}.
Severity guide:
- high: medical/cure claims, financial return guarantees, fabricated certifications/awards, absolute guarantees ("100% effective", "risk-free")
- medium: unverified stats/percentages, fake scarcity ("only 2 left"), unsubstantiated "#1" superlatives
- low: mild puffery or vague timing claims.`;

export async function validateContentClaims(
  input: ValidateClaimsInput,
): Promise<ValidationResult> {
  const fullText = `${input.caption}\n${input.cta}\n${input.hashtags.join(' ')}`;
  const businessContext = `Business: ${input.businessName}\nIndustry: ${input.industry}\nDescription: ${input.businessDescription}`;

  // Layer 1: Fast deterministic rule-based scanner
  const ruleFlags = runRuleBasedClaimsValidation(fullText, businessContext);

  // Layer 2: LLM-based claim verification against business details
  const client = input.llmClient ?? defaultLlmClient;
  let llmFlags: ClaimFlag[] = [];

  if (client.isConfigured()) {
    try {
      const userPrompt = `${businessContext}\n\nGenerated Social Post Content:\nCaption: ${input.caption}\nCTA: ${input.cta}\nHashtags: ${input.hashtags.join(' ')}`;
      const { data } = await generateValidatedJson(
        client,
        VALIDATOR_SYSTEM_PROMPT,
        userPrompt,
        llmClaimListSchema,
      );
      llmFlags = data.claims.map((c) => ({
        claim: c.claim,
        reason: c.reason,
        severity: c.severity,
        layer: 'llm' as const,
        category: 'Unsupported Claim (AI Audit)',
      }));
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : 'unknown' },
        'Layer 2 LLM claims check skipped due to provider error; Layer 1 rules still enforced',
      );
    }
  }

  const merged = mergeValidationFlags(ruleFlags, llmFlags);
  return buildValidationSummary(merged);
}
