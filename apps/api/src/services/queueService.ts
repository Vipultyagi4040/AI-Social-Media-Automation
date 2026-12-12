import { Queue } from 'bullmq';
import crypto from 'node:crypto';
import type { Platform } from '@postpilot/shared';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { createRedisConnection } from '../lib/redis.js';

export const PUBLISH_QUEUE_NAME = 'publish';

export interface PublishQueuePayload {
  publishJobId: string;
  postId: string;
  versionId: string;
  platform: Platform;
  idempotencyKey: string;
}

const globalForQueue = globalThis as unknown as {
  publishQueue?: Queue<PublishQueuePayload>;
};

export function getPublishQueue(): Queue<PublishQueuePayload> {
  if (!globalForQueue.publishQueue) {
    const connection = createRedisConnection('bullmq-queue');
    globalForQueue.publishQueue = new Queue<PublishQueuePayload>(PUBLISH_QUEUE_NAME, {
      connection,
      defaultJobOptions: {
        attempts: 4,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: { age: 24 * 3600, count: 500 },
        removeOnFail: { age: 7 * 24 * 3600, count: 500 },
      },
    });
  }
  return globalForQueue.publishQueue;
}

export function computePublishIdempotencyKey(params: {
  postId: string;
  platform: Platform;
  versionId: string;
  scheduledFor?: Date | null;
}): string {
  const schedulePart = params.scheduledFor ? params.scheduledFor.toISOString() : 'now';
  const raw = `${params.postId}:${params.platform}:${params.versionId}:${schedulePart}`;
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export async function enqueuePublishJob(
  payload: PublishQueuePayload,
  scheduledFor?: Date | null,
): Promise<string> {
  const queue = getPublishQueue();
  const delay = scheduledFor ? Math.max(0, scheduledFor.getTime() - Date.now()) : 0;

  const job = await queue.add('publish-post', payload, {
    jobId: payload.idempotencyKey,
    delay,
  });

  logger.info(
    {
      publishJobId: payload.publishJobId,
      bullmqJobId: job.id,
      delayMs: delay,
      platform: payload.platform,
    },
    'Enqueued publish job to BullMQ',
  );

  return String(job.id ?? payload.idempotencyKey);
}

export async function removeQueuedJobIfPresent(bullmqJobId: string): Promise<void> {
  try {
    const queue = getPublishQueue();
    const job = await queue.getJob(bullmqJobId);
    if (job) {
      await job.remove();
      logger.info({ bullmqJobId }, 'Removed BullMQ job');
    }
  } catch (err) {
    logger.warn(
      { bullmqJobId, err: err instanceof Error ? err.message : 'unknown' },
      'Could not remove BullMQ job (may already be active or absent)',
    );
  }
}

export async function getMockProviderConfig(): Promise<{
  forceFail: boolean;
  failureRate: number;
}> {
  const connection = createRedisConnection('mock-config');
  try {
    const raw = await connection.get('postpilot:mock_config');
    if (raw) {
      const parsed = JSON.parse(raw) as { forceFail?: boolean; failureRate?: number };
      return {
        forceFail: Boolean(parsed.forceFail),
        failureRate:
          typeof parsed.failureRate === 'number' ? parsed.failureRate : env.MOCK_FAILURE_RATE,
      };
    }
  } catch {
    // Fall back to env default if Redis unavailable
  } finally {
    await connection.quit().catch(() => undefined);
  }
  return {
    forceFail: false,
    failureRate: env.MOCK_FAILURE_RATE,
  };
}

export async function setMockProviderConfig(update: {
  forceFail?: boolean;
  failureRate?: number;
}): Promise<{ forceFail: boolean; failureRate: number }> {
  const current = await getMockProviderConfig();
  const next = {
    forceFail: update.forceFail ?? current.forceFail,
    failureRate: update.failureRate ?? current.failureRate,
  };
  const connection = createRedisConnection('mock-config-write');
  try {
    await connection.set('postpilot:mock_config', JSON.stringify(next));
  } finally {
    await connection.quit().catch(() => undefined);
  }
  return next;
}
