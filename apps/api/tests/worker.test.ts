import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  transaction: vi.fn(),
  queryRaw: vi.fn(),
  postFindUnique: vi.fn(),
  versionFindUnique: vi.fn(),
  jobUpdate: vi.fn(),
  attemptCreate: vi.fn(),
}));

vi.mock('../src/lib/prisma.js', () => ({
  prisma: {
    $transaction: mocks.transaction,
  },
}));

import { processPublishJob } from '../src/worker.js';
import type { PublishingProvider } from '../src/services/publishingProvider.js';

const basePayload = {
  publishJobId: '11111111-1111-4111-8111-111111111111',
  postId: '22222222-2222-4222-8222-222222222222',
  versionId: '33333333-3333-4333-8333-333333333333',
  platform: 'FACEBOOK' as const,
  idempotencyKey: 'key-123',
};

describe('Publish Worker Processor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.transaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        $queryRaw: mocks.queryRaw,
        post: { findUnique: mocks.postFindUnique },
        postVersion: { findUnique: mocks.versionFindUnique },
        publishJob: { update: mocks.jobUpdate },
        jobAttempt: { create: mocks.attemptCreate },
      }),
    );
  });

  it('publishes an approved job and writes SUCCESS attempt', async () => {
    mocks.queryRaw.mockResolvedValueOnce([
      {
        id: basePayload.publishJobId,
        post_id: basePayload.postId,
        version_id: basePayload.versionId,
        platform: 'FACEBOOK',
        status: 'QUEUED',
        idempotency_key: 'key-123',
        attempts: 0,
        max_attempts: 4,
      },
    ]);
    mocks.postFindUnique.mockResolvedValueOnce({ status: 'APPROVED' });
    mocks.versionFindUnique.mockResolvedValueOnce({
      id: basePayload.versionId,
      caption: 'Hello world',
      hashtags: ['#a', '#b', '#c', '#d', '#e'],
      cta: 'Learn more',
    });
    mocks.jobUpdate.mockResolvedValue({
      id: basePayload.publishJobId,
      postId: basePayload.postId,
      versionId: basePayload.versionId,
      platform: 'FACEBOOK',
      idempotencyKey: 'key-123',
      attempts: 1,
      maxAttempts: 4,
    });

    const provider: PublishingProvider = {
      name: 'mock',
      publish: vi.fn().mockResolvedValue({
        provider: 'mock',
        providerPostId: 'mock_fb_123',
        rawResponse: { ok: true },
      }),
    };

    const result = await processPublishJob(basePayload, 1, 4, provider);
    expect(result.outcome).toBe('PUBLISHED');
    expect(provider.publish).toHaveBeenCalledTimes(1);
    expect(mocks.attemptCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ outcome: 'SUCCESS', attemptNo: 1 }),
      }),
    );
  });

  it('skips already PUBLISHED jobs without calling provider', async () => {
    mocks.queryRaw.mockResolvedValueOnce([
      {
        id: basePayload.publishJobId,
        post_id: basePayload.postId,
        version_id: basePayload.versionId,
        platform: 'FACEBOOK',
        status: 'PUBLISHED',
        idempotency_key: 'key-123',
        attempts: 1,
        max_attempts: 4,
      },
    ]);

    const provider: PublishingProvider = {
      name: 'mock',
      publish: vi.fn(),
    };

    const result = await processPublishJob(basePayload, 1, 4, provider);
    expect(result.outcome).toBe('SKIPPED');
    expect(provider.publish).not.toHaveBeenCalled();
  });

  it('skips CANCELLED jobs without calling provider', async () => {
    mocks.queryRaw.mockResolvedValueOnce([
      {
        id: basePayload.publishJobId,
        post_id: basePayload.postId,
        version_id: basePayload.versionId,
        platform: 'FACEBOOK',
        status: 'CANCELLED',
        idempotency_key: 'key-123',
        attempts: 0,
        max_attempts: 4,
      },
    ]);

    const provider: PublishingProvider = {
      name: 'mock',
      publish: vi.fn(),
    };

    const result = await processPublishJob(basePayload, 1, 4, provider);
    expect(result.outcome).toBe('SKIPPED');
    expect(provider.publish).not.toHaveBeenCalled();
  });

  it('re-queues and throws on non-final failure, then marks FAILED on final attempt', async () => {
    const setupActiveJob = (attemptsSoFar: number) => {
      mocks.queryRaw.mockResolvedValueOnce([
        {
          id: basePayload.publishJobId,
          post_id: basePayload.postId,
          version_id: basePayload.versionId,
          platform: 'FACEBOOK',
          status: 'QUEUED',
          idempotency_key: 'key-123',
          attempts: attemptsSoFar,
          max_attempts: 4,
        },
      ]);
      mocks.postFindUnique.mockResolvedValueOnce({ status: 'APPROVED' });
      mocks.versionFindUnique.mockResolvedValueOnce({
        id: basePayload.versionId,
        caption: 'Hello world',
        hashtags: ['#a', '#b', '#c', '#d', '#e'],
        cta: 'Learn more',
      });
      mocks.jobUpdate.mockResolvedValue({
        id: basePayload.publishJobId,
        postId: basePayload.postId,
        versionId: basePayload.versionId,
        platform: 'FACEBOOK',
        idempotencyKey: 'key-123',
        attempts: attemptsSoFar + 1,
        maxAttempts: 4,
      });
    };

    const failingProvider: PublishingProvider = {
      name: 'mock',
      publish: vi.fn().mockRejectedValue(new Error('Upstream timeout')),
    };

    // Attempt 1 of 4 -> throws for retry & updates status back to QUEUED
    setupActiveJob(0);
    await expect(processPublishJob(basePayload, 1, 4, failingProvider)).rejects.toThrow(
      'Upstream timeout',
    );
    expect(mocks.jobUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'QUEUED', lastError: 'Upstream timeout' }),
      }),
    );

    // Attempt 4 of 4 -> marks FAILED cleanly
    setupActiveJob(3);
    const finalResult = await processPublishJob(basePayload, 4, 4, failingProvider);
    expect(finalResult.outcome).toBe('FAILED');
    expect(mocks.jobUpdate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'FAILED', lastError: 'Upstream timeout' }),
      }),
    );
  });
});
