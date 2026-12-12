import { Worker, type Job } from 'bullmq';
import type { Prisma } from '@prisma/client';
import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { prisma } from './lib/prisma.js';
import { createRedisConnection } from './lib/redis.js';
import {
  getPublishingProvider,
  ProviderDuplicateError,
  ProviderPublishError,
  type PublishingProvider,
} from './services/publishingProvider.js';
import {
  enqueuePublishJob,
  getPublishQueue,
  PUBLISH_QUEUE_NAME,
  type PublishQueuePayload,
} from './services/queueService.js';

export interface ProcessJobResult {
  outcome: 'PUBLISHED' | 'SKIPPED' | 'RETRY' | 'FAILED';
  reason?: string;
}

/**
 * Core worker processor with transactional SELECT ... FOR UPDATE row locking,
 * approval re-verification, and provider-level idempotency.
 */
export async function processPublishJob(
  payload: PublishQueuePayload,
  attemptNumber: number,
  maxAttempts: number,
  provider: PublishingProvider = getPublishingProvider(),
): Promise<ProcessJobResult> {
  const startedAt = new Date();

  // Layer 4 Idempotency + AP-3: Lock job row inside a transaction and verify state
  const precheck = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<
      Array<{
        id: string;
        post_id: string;
        version_id: string;
        platform: 'FACEBOOK' | 'INSTAGRAM';
        status: string;
        idempotency_key: string;
        attempts: number;
        max_attempts: number;
      }>
    >`SELECT id, post_id, version_id, platform, status, idempotency_key, attempts, max_attempts
      FROM publish_jobs
      WHERE id = ${payload.publishJobId}::uuid
      FOR UPDATE`;

    const jobRow = lockedRows[0];
    if (!jobRow) {
      return { action: 'SKIP' as const, reason: 'Job record not found' };
    }
    if (jobRow.status === 'PUBLISHED') {
      return { action: 'SKIP' as const, reason: 'Already PUBLISHED' };
    }
    if (jobRow.status === 'CANCELLED') {
      return { action: 'SKIP' as const, reason: 'Job was CANCELLED' };
    }

    const post = await tx.post.findUnique({
      where: { id: jobRow.post_id },
      select: { status: true },
    });
    if (!post || post.status !== 'APPROVED') {
      await tx.publishJob.update({
        where: { id: jobRow.id },
        data: {
          status: 'CANCELLED',
          lastError: `Post status is ${post?.status ?? 'MISSING'}, not APPROVED`,
        },
      });
      return { action: 'SKIP' as const, reason: 'Post is not APPROVED' };
    }

    const version = await tx.postVersion.findUnique({
      where: { id: jobRow.version_id },
    });
    if (!version) {
      return { action: 'SKIP' as const, reason: 'Post version not found' };
    }

    const updatedJob = await tx.publishJob.update({
      where: { id: jobRow.id },
      data: {
        status: 'PROCESSING',
        attempts: { increment: 1 },
      },
    });

    return {
      action: 'PROCEED' as const,
      job: updatedJob,
      version,
    };
  });

  if (precheck.action === 'SKIP') {
    logger.info(
      { publishJobId: payload.publishJobId, reason: precheck.reason },
      'Worker skipped publish job',
    );
    return { outcome: 'SKIPPED', reason: precheck.reason };
  }

  const { job, version } = precheck;
  const currentAttempt = job.attempts;

  try {
    const result = await provider.publish({
      postId: job.postId,
      versionId: job.versionId,
      platform: job.platform,
      caption: version.caption,
      hashtags: version.hashtags,
      cta: version.cta,
      idempotencyKey: job.idempotencyKey,
    });

    const finishedAt = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.publishJob.update({
        where: { id: job.id },
        data: {
          status: 'PUBLISHED',
          provider: result.provider,
          providerPostId: result.providerPostId,
          publishedAt: finishedAt,
          lastError: null,
        },
      });

      await tx.jobAttempt.create({
        data: {
          jobId: job.id,
          attemptNo: currentAttempt,
          startedAt,
          finishedAt,
          outcome: 'SUCCESS',
          providerResponse: result.rawResponse as Prisma.InputJsonValue,
        },
      });
    });

    logger.info(
      {
        publishJobId: job.id,
        platform: job.platform,
        providerPostId: result.providerPostId,
        attempt: currentAttempt,
      },
      'Publish job succeeded',
    );
    return { outcome: 'PUBLISHED' };
  } catch (err) {
    if (err instanceof ProviderDuplicateError) {
      logger.warn({ publishJobId: job.id }, 'Provider rejected duplicate idempotency key; skipping');
      return { outcome: 'SKIPPED', reason: err.message };
    }

    const finishedAt = new Date();
    const errorMessage = err instanceof Error ? err.message : 'Unknown publishing error';
    const providerResponse =
      err instanceof ProviderPublishError && err.responseBody ? err.responseBody : undefined;

    const isFinalAttempt = attemptNumber >= maxAttempts || currentAttempt >= job.maxAttempts;
    const nextStatus = isFinalAttempt ? 'FAILED' : 'QUEUED';

    await prisma.$transaction(async (tx) => {
      await tx.publishJob.update({
        where: { id: job.id },
        data: {
          status: nextStatus,
          lastError: errorMessage,
        },
      });

      await tx.jobAttempt.create({
        data: {
          jobId: job.id,
          attemptNo: currentAttempt,
          startedAt,
          finishedAt,
          outcome: 'FAILURE',
          errorMessage,
          ...(providerResponse
            ? { providerResponse: providerResponse as Prisma.InputJsonValue }
            : {}),
        },
      });
    });

    logger.warn(
      {
        publishJobId: job.id,
        attempt: currentAttempt,
        maxAttempts,
        nextStatus,
        errorMessage,
      },
      'Publish job attempt failed',
    );

    if (isFinalAttempt) {
      return { outcome: 'FAILED', reason: errorMessage };
    }

    // Throw so BullMQ schedules exponential backoff retry
    throw err;
  }
}

/**
 * Boot reconciliation: re-enqueues SCHEDULED or QUEUED jobs whose BullMQ entry
 * is missing (e.g. Redis restart / data flush), keeping Postgres as source of truth.
 */
export async function reconcileScheduledJobs(): Promise<number> {
  const pendingJobs = await prisma.publishJob.findMany({
    where: {
      status: { in: ['SCHEDULED', 'QUEUED'] },
      post: { status: 'APPROVED' },
    },
  });

  if (pendingJobs.length === 0) return 0;

  const queue = getPublishQueue();
  let reenqueued = 0;

  for (const job of pendingJobs) {
    const existing = await queue.getJob(job.idempotencyKey);
    if (!existing) {
      const bullmqJobId = await enqueuePublishJob(
        {
          publishJobId: job.id,
          postId: job.postId,
          versionId: job.versionId,
          platform: job.platform,
          idempotencyKey: job.idempotencyKey,
        },
        job.scheduledFor,
      );
      await prisma.publishJob.update({
        where: { id: job.id },
        data: { bullmqJobId },
      });
      reenqueued += 1;
    }
  }

  logger.info({ scanned: pendingJobs.length, reenqueued }, 'Boot reconciliation completed');
  return reenqueued;
}

async function startWorker() {
  const connection = createRedisConnection('bullmq-worker');
  await reconcileScheduledJobs();

  const worker = new Worker<PublishQueuePayload>(
    PUBLISH_QUEUE_NAME,
    async (job: Job<PublishQueuePayload>) => {
      const maxAttempts = job.opts.attempts ?? 4;
      const attemptNumber = job.attemptsMade + 1;
      await processPublishJob(job.data, attemptNumber, maxAttempts);
    },
    {
      connection,
      concurrency: env.WORKER_CONCURRENCY,
    },
  );

  worker.on('completed', (job) => {
    logger.debug({ jobId: job.id }, 'BullMQ job completed');
  });

  worker.on('failed', (job, err) => {
    logger.warn({ jobId: job?.id, err: err.message }, 'BullMQ job attempt failed');
  });

  logger.info(
    { concurrency: env.WORKER_CONCURRENCY, queue: PUBLISH_QUEUE_NAME },
    'PostPilot BullMQ worker started',
  );

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down worker gracefully');
    await worker.close();
    await prisma.$disconnect();
    await connection.quit().catch(() => undefined);
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

const isMain = process.argv[1]?.includes('worker');
if (isMain) {
  startWorker().catch((err) => {
    logger.error({ err }, 'Worker crashed on startup');
    process.exit(1);
  });
}
