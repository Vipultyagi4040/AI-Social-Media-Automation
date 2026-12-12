import { describe, expect, it } from 'vitest';
import {
  buildValidationSummary,
  canPublishPost,
  canTransitionJob,
  canTransitionPost,
  generatePostSchema,
  platformContentSchema,
  publishPostSchema,
  runRuleBasedClaimsValidation,
} from './index.js';

describe('Claims Validator Rules (Layer 1)', () => {
  it('flags high-severity guaranteed and medical claims not in business details', () => {
    const flags = runRuleBasedClaimsValidation(
      'Our herbal tea is 100% effective and cures insomnia overnight!',
      'Organic chamomile and peppermint tea blended in Oregon.',
    );

    expect(flags.length).toBeGreaterThanOrEqual(2);
    expect(flags.some((f) => f.severity === 'high' && f.claim.toLowerCase().includes('100% effective'))).toBe(true);
    expect(flags.some((f) => f.severity === 'high' && f.claim.toLowerCase().includes('cures'))).toBe(true);

    const summary = buildValidationSummary(flags);
    expect(summary.blocked).toBe(true);
    expect(summary.passed).toBe(false);
  });

  it('allows claims explicitly supported by business description', () => {
    const flags = runRuleBasedClaimsValidation(
      'Try our ISO certified coffee roaster today.',
      'We are an ISO certified coffee roastery founded in 2018.',
    );
    expect(flags).toHaveLength(0);
    expect(buildValidationSummary(flags).passed).toBe(true);
  });

  it('flags medium-severity superlatives without blocking approval', () => {
    const flags = runRuleBasedClaimsValidation(
      'Rated #1 coffee shop by morning commuters.',
      'Local neighborhood espresso bar.',
    );
    expect(flags.some((f) => f.severity === 'medium')).toBe(true);
    const summary = buildValidationSummary(flags);
    expect(summary.blocked).toBe(false);
    expect(summary.passed).toBe(false);
  });
});

describe('Status Transition Rules', () => {
  it('only allows publishing when status is APPROVED', () => {
    expect(canPublishPost('APPROVED')).toBe(true);
    expect(canPublishPost('DRAFT')).toBe(false);
    expect(canPublishPost('PENDING_APPROVAL')).toBe(false);
    expect(canPublishPost('REJECTED')).toBe(false);
  });

  it('enforces valid post lifecycle transitions', () => {
    expect(canTransitionPost('DRAFT', 'PENDING_APPROVAL')).toBe(true);
    expect(canTransitionPost('PENDING_APPROVAL', 'APPROVED')).toBe(true);
    expect(canTransitionPost('PENDING_APPROVAL', 'REJECTED')).toBe(true);
    expect(canTransitionPost('DRAFT', 'APPROVED')).toBe(false);
  });

  it('enforces valid job lifecycle transitions', () => {
    expect(canTransitionJob('QUEUED', 'PROCESSING')).toBe(true);
    expect(canTransitionJob('PROCESSING', 'PUBLISHED')).toBe(true);
    expect(canTransitionJob('FAILED', 'QUEUED')).toBe(true);
    expect(canTransitionJob('PUBLISHED', 'QUEUED')).toBe(false);
    expect(canTransitionJob('CANCELLED', 'PROCESSING')).toBe(false);
  });
});

describe('Zod Schemas', () => {
  it('validates platform content hashtags count (5 to 15)', () => {
    const tooFew = platformContentSchema.safeParse({
      caption: 'Fresh morning roast!',
      hashtags: ['coffee', 'morning'],
      cta: 'Order now',
    });
    expect(tooFew.success).toBe(false);

    const valid = platformContentSchema.safeParse({
      caption: 'Fresh morning roast brewed to order!',
      hashtags: ['coffee', 'espresso', 'roast', 'morning', 'cafe'],
      cta: 'Visit our shop today',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.hashtags[0]).toBe('#coffee');
    }
  });

  it('requires future scheduledFor when publish mode is schedule', () => {
    const missing = publishPostSchema.safeParse({
      platforms: ['FACEBOOK'],
      mode: 'schedule',
    });
    expect(missing.success).toBe(false);

    const past = publishPostSchema.safeParse({
      platforms: ['FACEBOOK'],
      mode: 'schedule',
      scheduledFor: '2020-01-01T10:00:00.000Z',
    });
    expect(past.success).toBe(false);

    const future = publishPostSchema.safeParse({
      platforms: ['FACEBOOK'],
      mode: 'schedule',
      scheduledFor: new Date(Date.now() + 3600_000).toISOString(),
    });
    expect(future.success).toBe(true);
  });

  it('validates generatePostSchema requires at least one platform', () => {
    const res = generatePostSchema.safeParse({
      businessName: 'Acme',
      industry: 'Retail',
      description: 'Quality goods for everyday shoppers.',
      topic: 'Spring sale',
      targetAudience: 'Families',
      tone: 'friendly',
      platforms: [],
    });
    expect(res.success).toBe(false);
  });
});
