import type { ZodType } from 'zod';
import { env } from '../config/env.js';
import { ExternalServiceError } from '../lib/errors.js';
import { logger } from '../lib/logger.js';

export interface LlmCompletionResult {
  rawText: string;
  model: string;
}

export interface LlmClient {
  readonly provider: string;
  readonly model: string;
  isConfigured(): boolean;
  completeJson(systemPrompt: string, userPrompt: string): Promise<LlmCompletionResult>;
}

const DEFAULT_MODELS: Record<'anthropic' | 'openai' | 'gemini', string> = {
  anthropic: 'claude-3-5-sonnet-latest',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-3.5-flash-lite',
};

const LLM_TIMEOUT_MS = 30_000;

function extractJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

export class EnvLlmClient implements LlmClient {
  public readonly provider: 'anthropic' | 'openai' | 'gemini';
  public readonly model: string;

  constructor() {
    this.provider = env.LLM_PROVIDER;
    this.model = env.LLM_MODEL?.trim() || DEFAULT_MODELS[this.provider];
  }

  isConfigured(): boolean {
    if (this.provider === 'anthropic') return Boolean(env.ANTHROPIC_API_KEY);
    if (this.provider === 'openai') return Boolean(env.OPENAI_API_KEY);
    return Boolean(env.GEMINI_API_KEY);
  }

  async completeJson(systemPrompt: string, userPrompt: string): Promise<LlmCompletionResult> {
    if (!this.isConfigured()) {
      throw new ExternalServiceError(
        `AI provider "${this.provider}" is not configured. Please set the corresponding API key in .env.`,
      );
    }

    if (this.provider === 'anthropic') {
      return this.callAnthropic(systemPrompt, userPrompt);
    }
    if (this.provider === 'openai') {
      return this.callOpenAI(systemPrompt, userPrompt);
    }
    return this.callGemini(systemPrompt, userPrompt);
  }

  private async callAnthropic(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<LlmCompletionResult> {
    try {
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': env.ANTHROPIC_API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 1800,
          temperature: 0.7,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        logger.warn({ status: response.status, body: body.slice(0, 300) }, 'Anthropic API error');
        throw new ExternalServiceError(
          `AI provider returned HTTP ${response.status}. Please try again.`,
        );
      }

      const data = (await response.json()) as {
        content?: Array<{ type: string; text?: string }>;
        model?: string;
      };
      const text = data.content?.find((c) => c.type === 'text')?.text ?? '';
      return { rawText: text, model: data.model || this.model };
    } catch (err) {
      if (err instanceof ExternalServiceError) throw err;
      logger.error({ err }, 'Anthropic request failed');
      throw new ExternalServiceError('AI generation timed out or failed. Please retry.');
    }
  }

  private async callOpenAI(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<LlmCompletionResult> {
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.7,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        logger.warn({ status: response.status, body: body.slice(0, 300) }, 'OpenAI API error');
        throw new ExternalServiceError(
          `AI provider returned HTTP ${response.status}. Please try again.`,
        );
      }

      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        model?: string;
      };
      const text = data.choices?.[0]?.message?.content ?? '';
      return { rawText: text, model: data.model || this.model };
    } catch (err) {
      if (err instanceof ExternalServiceError) throw err;
      logger.error({ err }, 'OpenAI request failed');
      throw new ExternalServiceError('AI generation timed out or failed. Please retry.');
    }
  }

  private async callGemini(
    systemPrompt: string,
    userPrompt: string,
  ): Promise<LlmCompletionResult> {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        this.model,
      )}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.7,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        logger.warn({ status: response.status, body: body.slice(0, 300) }, 'Gemini API error');
        throw new ExternalServiceError(
          `AI provider returned HTTP ${response.status}. Please try again.`,
        );
      }

      const data = (await response.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      return { rawText: text, model: this.model };
    } catch (err) {
      if (err instanceof ExternalServiceError) throw err;
      logger.error({ err }, 'Gemini request failed');
      throw new ExternalServiceError('AI generation timed out or failed. Please retry.');
    }
  }
}

export const defaultLlmClient = new EnvLlmClient();

/**
 * Requests structured JSON from an LLM client and validates with Zod.
 * Retries once with explicit repair feedback if JSON parsing or schema validation fails.
 */
export async function generateValidatedJson<T>(
  client: LlmClient,
  systemPrompt: string,
  userPrompt: string,
  schema: ZodType<T>,
): Promise<{ data: T; model: string }> {
  let lastErrorMessage = 'Invalid JSON';
  let currentPrompt = userPrompt;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const completion = await client.completeJson(systemPrompt, currentPrompt);
    try {
      const cleaned = extractJsonText(completion.rawText);
      const parsedJson: unknown = JSON.parse(cleaned);
      const validated = schema.safeParse(parsedJson);
      if (validated.success) {
        return { data: validated.data, model: completion.model };
      }
      lastErrorMessage = validated.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ');
    } catch (err) {
      lastErrorMessage = err instanceof Error ? err.message : 'Malformed JSON output';
    }

    logger.warn({ attempt, lastErrorMessage }, 'LLM structured output failed validation, retrying');
    currentPrompt = `${userPrompt}\n\nYour previous output failed JSON/schema validation (${lastErrorMessage}). Return ONLY a valid JSON object matching the exact schema without markdown or commentary.`;
  }

  throw new ExternalServiceError(
    `AI returned invalid structured output after retry (${lastErrorMessage}). Please try again.`,
  );
}
