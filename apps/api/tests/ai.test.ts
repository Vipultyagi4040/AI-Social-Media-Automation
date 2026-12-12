import { describe, expect, it, vi } from 'vitest';
import { platformContentSchema } from '@postpilot/shared';
import { ExternalServiceError } from '../src/lib/errors.js';
import {
  generateCaptionVariants,
  orchestratePostGeneration,
} from '../src/services/aiOrchestrator.js';
import { generateValidatedJson, type LlmClient } from '../src/services/llmClient.js';

describe('AI Client & LangGraph Orchestration', () => {
  it('retries once when LLM returns invalid JSON and succeeds on valid retry', async () => {
    const completeJson = vi
      .fn()
      .mockResolvedValueOnce({ rawText: 'not valid json {{{', model: 'mock-claude' })
      .mockResolvedValueOnce({
        rawText: JSON.stringify({
          caption: 'Fresh roasted single-origin beans delivered weekly in Portland.',
          hashtags: ['#coffee', '#portland', '#roastery', '#espresso', '#morningbrew'],
          cta: 'Order your bag today',
        }),
        model: 'mock-claude',
      });

    const mockClient: LlmClient = {
      provider: 'anthropic',
      model: 'mock-claude',
      isConfigured: () => true,
      completeJson,
    };

    const result = await generateValidatedJson(
      mockClient,
      'system',
      'user',
      platformContentSchema,
    );

    expect(completeJson).toHaveBeenCalledTimes(2);
    expect(result.data.hashtags).toHaveLength(5);
    expect(result.model).toBe('mock-claude');
  });

  it('throws friendly ExternalServiceError if LLM fails Zod schema twice', async () => {
    const completeJson = vi.fn().mockResolvedValue({
      rawText: JSON.stringify({ caption: 'Hi', hashtags: ['#onlyone'], cta: 'Go' }),
      model: 'mock-claude',
    });

    const mockClient: LlmClient = {
      provider: 'anthropic',
      model: 'mock-claude',
      isConfigured: () => true,
      completeJson,
    };

    await expect(
      generateValidatedJson(mockClient, 'system', 'user', platformContentSchema),
    ).rejects.toThrow(ExternalServiceError);
    expect(completeJson).toHaveBeenCalledTimes(2);
  });

  it('runs LangGraph auto_revise loop when initial draft contains high-severity claims', async () => {
    const completeJson = vi
      .fn()
      // 1. Initial generate contains risky "100% effective" claim
      .mockResolvedValueOnce({
        rawText: JSON.stringify({
          FACEBOOK: {
            caption: 'Our new cold brew is 100% effective at curing afternoon fatigue!',
            hashtags: ['#coldbrew', '#coffee', '#portland', '#roastery', '#specialtycoffee'],
            cta: 'Try it today',
          },
        }),
        model: 'mock-claude',
      })
      // 2. Layer 2 LLM validation pass 1
      .mockResolvedValueOnce({
        rawText: JSON.stringify({ claims: [] }),
        model: 'mock-claude',
      })
      // 3. Auto-revise removes risky claim
      .mockResolvedValueOnce({
        rawText: JSON.stringify({
          FACEBOOK: {
            caption: 'Enjoy smooth, small-batch cold brew roasted weekly in Portland.',
            hashtags: ['#coldbrew', '#coffee', '#portland', '#roastery', '#specialtycoffee'],
            cta: 'Order your weekly roast',
          },
        }),
        model: 'mock-claude',
      })
      // 4. Layer 2 LLM validation pass 2
      .mockResolvedValueOnce({
        rawText: JSON.stringify({ claims: [] }),
        model: 'mock-claude',
      });

    const mockClient: LlmClient = {
      provider: 'anthropic',
      model: 'mock-claude',
      isConfigured: () => true,
      completeJson,
    };

    const drafts = await orchestratePostGeneration(
      {
        businessName: 'Verdant Roast',
        industry: 'Coffee',
        description: 'Small-batch coffee roasted weekly in Portland.',
        topic: 'Cold brew launch',
        targetAudience: 'Coffee drinkers',
        tone: 'friendly',
        platforms: ['FACEBOOK'],
      },
      mockClient,
    );

    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.caption).not.toContain('100% effective');
    expect(drafts[0]!.validationResult.blocked).toBe(false);
    expect(completeJson).toHaveBeenCalledTimes(4);
  });

  it('generates 3 validated A/B/C caption variants and runs claims validation on each', async () => {
    const completeJson = vi
      .fn()
      .mockResolvedValueOnce({
        rawText: JSON.stringify({
          variants: [
            {
              angle: 'Storytelling',
              caption: 'Every Friday we roast single-origin beans in small Portland batches.',
              cta: 'Taste this week’s roast',
            },
            {
              angle: 'Benefit-Led',
              caption: 'Freshly roasted beans delivered in compostable bags straight to your door.',
              cta: 'Start your subscription',
            },
            {
              angle: 'Question Hook',
              caption: 'Ready to upgrade your morning pour-over ritual with ethical single-origin coffee?',
              cta: 'Explore our blends',
            },
          ],
        }),
        model: 'mock-gemini',
      })
      .mockResolvedValue({
        rawText: JSON.stringify({ claims: [] }),
        model: 'mock-gemini',
      });

    const mockClient: LlmClient = {
      provider: 'gemini',
      model: 'mock-gemini',
      isConfigured: () => true,
      completeJson,
    };

    const result = await generateCaptionVariants(
      {
        businessName: 'Verdant Roast',
        industry: 'Coffee',
        description: 'Small-batch coffee roasted weekly in Portland.',
        topic: 'Weekly roast',
        targetAudience: 'Coffee lovers',
        tone: 'friendly',
        platform: 'INSTAGRAM',
        count: 3,
        hashtags: ['#coffee', '#portland', '#roast', '#morning', '#brew'],
      },
      mockClient,
    );

    expect(result.variants).toHaveLength(3);
    expect(result.variants[0]!.angle).toBe('Storytelling');
    expect(result.variants.every((v) => !v.validationResult.blocked)).toBe(true);
  });
});
