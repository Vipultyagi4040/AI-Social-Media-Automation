import crypto from 'node:crypto';
import type { Platform } from '@postpilot/shared';
import { env } from '../config/env.js';
import { prisma } from '../lib/prisma.js';
import { getMockProviderConfig } from './queueService.js';

export interface PublishPayload {
  postId: string;
  versionId: string;
  platform: Platform;
  caption: string;
  hashtags: string[];
  cta: string;
  idempotencyKey: string;
}

export interface PublishResult {
  provider: string;
  providerPostId: string;
  rawResponse: Record<string, unknown>;
}

export interface PublishingProvider {
  readonly name: string;
  publish(payload: PublishPayload): Promise<PublishResult>;
}

export class ProviderDuplicateError extends Error {
  constructor(idempotencyKey: string) {
    super(`Provider rejected duplicate idempotency key: ${idempotencyKey}`);
    this.name = 'ProviderDuplicateError';
  }
}

export class ProviderPublishError extends Error {
  public readonly responseBody?: Record<string, unknown>;
  constructor(message: string, responseBody?: Record<string, unknown>) {
    super(message);
    this.name = 'ProviderPublishError';
    this.responseBody = responseBody;
  }
}

export class MockProvider implements PublishingProvider {
  public readonly name = 'mock';

  async publish(payload: PublishPayload): Promise<PublishResult> {
    // Layer 5 Idempotency: provider-level key storage and duplicate rejection
    const existing = await prisma.providerDelivery.findUnique({
      where: { idempotencyKey: payload.idempotencyKey },
    });
    if (existing) {
      throw new ProviderDuplicateError(payload.idempotencyKey);
    }

    // Small realistic network simulation (250ms)
    await new Promise((resolve) => setTimeout(resolve, 250));

    const config = await getMockProviderConfig();
    if (config.forceFail || Math.random() < config.failureRate) {
      throw new ProviderPublishError(
        config.forceFail
          ? 'MOCK PROVIDER: Simulated failure triggered by Force Fail toggle'
          : `MOCK PROVIDER: Simulated transient upstream error (rate=${config.failureRate})`,
        {
          provider: 'mock',
          notice: 'MOCK – no real post is made',
          simulatedFailure: true,
          forceFail: config.forceFail,
          timestamp: new Date().toISOString(),
        },
      );
    }

    const providerPostId = `mock_${payload.platform.toLowerCase()}_${crypto.randomUUID().slice(0, 12)}`;
    const rawResponse = {
      provider: 'mock',
      notice: 'MOCK – no real post is made',
      platform: payload.platform,
      providerPostId,
      idempotencyKey: payload.idempotencyKey,
      publishedAt: new Date().toISOString(),
      preview: `${payload.caption.slice(0, 80)}...`,
    };

    await prisma.providerDelivery.create({
      data: {
        provider: this.name,
        idempotencyKey: payload.idempotencyKey,
        providerPostId,
        payload: rawResponse,
      },
    });

    return {
      provider: this.name,
      providerPostId,
      rawResponse,
    };
  }
}

export class MetaGraphProvider implements PublishingProvider {
  public readonly name = 'meta';

  async publish(payload: PublishPayload): Promise<PublishResult> {
    if (!env.META_PAGE_ACCESS_TOKEN) {
      throw new ProviderPublishError('META_PAGE_ACCESS_TOKEN is not configured');
    }

    const fullMessage = `${payload.caption}\n\n${payload.cta}\n\n${payload.hashtags.join(' ')}`;

    if (payload.platform === 'FACEBOOK') {
      const response = await fetch(
        `https://graph.facebook.com/v21.0/me/feed?access_token=${encodeURIComponent(
          env.META_PAGE_ACCESS_TOKEN,
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: fullMessage }),
          signal: AbortSignal.timeout(15_000),
        },
      );
      const data = (await response.json()) as Record<string, unknown>;
      if (!response.ok || typeof data.id !== 'string') {
        throw new ProviderPublishError('Meta Graph API Facebook publish failed', data);
      }
      return {
        provider: this.name,
        providerPostId: data.id,
        rawResponse: data,
      };
    }

    if (!env.META_IG_USER_ID) {
      throw new ProviderPublishError('META_IG_USER_ID is required for Instagram Graph publishing');
    }

    throw new ProviderPublishError(
      'Instagram Graph API requires an image_url media container; use MockProvider for text-only posts.',
    );
  }
}

export function getPublishingProvider(): PublishingProvider {
  if (env.PUBLISH_PROVIDER === 'meta' && env.META_PAGE_ACCESS_TOKEN) {
    return new MetaGraphProvider();
  }
  return new MockProvider();
}
