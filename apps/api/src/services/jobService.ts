import type { JobStatus, Platform, Prisma } from '@prisma/client';
import { ConflictError, ForbiddenError, NotFoundError } from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import {
  computePublishIdempotencyKey,
  enqueuePublishJob,
  removeQueuedJobIfPresent,
} from './queueService.js';

function serializeJob(
  j: Prisma.PublishJobGetPayload<{
    include: {
      jobAttempts: true;
      post: { include: { business: true } };
    };
  }>,
) {
  return {
    ...j,
    scheduledFor: j.scheduledFor ? j.scheduledFor.toISOString() : null,
    publishedAt: j.publishedAt ? j.publishedAt.toISOString() : null,
    createdAt: j.createdAt.toISOString(),
    updatedAt: j.updatedAt.toISOString(),
    jobAttempts: j.jobAttempts.map((a) => ({
      ...a,
      startedAt: a.startedAt.toISOString(),
      finishedAt: a.finishedAt ? a.finishedAt.toISOString() : null,
      providerResponse: (a.providerResponse as Record<string, unknown> | null) ?? null,
    })),
    post: j.post
      ? {
          id: j.post.id,
          topic: j.post.topic,
          status: j.post.status,
          business: j.post.business
            ? { id: j.post.business.id, name: j.post.business.name }
            : undefined,
        }
      : undefined,
  };
}

export const jobService = {
  async list(
    userId: string,
    query: {
      status?: JobStatus;
      platform?: Platform;
      postId?: string;
      page: number;
      limit: number;
    },
  ) {
    const where: Prisma.PublishJobWhereInput = {
      post: { createdBy: userId },
      ...(query.status ? { status: query.status } : {}),
      ...(query.platform ? { platform: query.platform } : {}),
      ...(query.postId ? { postId: query.postId } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.publishJob.findMany({
        where,
        include: {
          jobAttempts: { orderBy: { attemptNo: 'asc' } },
          post: { include: { business: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      prisma.publishJob.count({ where }),
    ]);

    return {
      jobs: items.map(serializeJob),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getById(userId: string, jobId: string) {
    const job = await prisma.publishJob.findFirst({
      where: {
        id: jobId,
        post: { createdBy: userId },
      },
      include: {
        jobAttempts: { orderBy: { attemptNo: 'asc' } },
        post: { include: { business: true } },
      },
    });

    if (!job) {
      throw new NotFoundError('Publish job not found');
    }

    return serializeJob(job);
  },

  async retry(userId: string, jobId: string) {
    const job = await prisma.publishJob.findFirst({
      where: { id: jobId, post: { createdBy: userId } },
      include: { post: true },
    });

    if (!job) {
      throw new NotFoundError('Publish job not found');
    }

    if (job.status !== 'FAILED') {
      throw new ConflictError(`Only FAILED jobs can be retried (current status: ${job.status})`);
    }

    if (job.post.status !== 'APPROVED') {
      throw new ForbiddenError(
        `Post must remain APPROVED before retrying (current status: ${job.post.status})`,
        'POST_NOT_APPROVED',
      );
    }

    // Generate a fresh manual-retry idempotency suffix so BullMQ doesn't ignore a completed/failed jobId
    const retryTimestamp = new Date();
    const retryKey = computePublishIdempotencyKey({
      postId: job.postId,
      platform: job.platform,
      versionId: job.versionId,
      scheduledFor: retryTimestamp,
    });

    // Clean up any old failed BullMQ job
    if (job.bullmqJobId) {
      await removeQueuedJobIfPresent(job.bullmqJobId);
    }

    const updated = await prisma.publishJob.update({
      where: { id: job.id },
      data: {
        status: 'QUEUED',
        idempotencyKey: retryKey,
        attempts: 0,
        lastError: null,
        scheduledFor: null,
      },
    });

    const bullmqJobId = await enqueuePublishJob(
      {
        publishJobId: updated.id,
        postId: updated.postId,
        versionId: updated.versionId,
        platform: updated.platform,
        idempotencyKey: retryKey,
      },
      null,
    );

    await prisma.publishJob.update({
      where: { id: updated.id },
      data: { bullmqJobId },
    });

    return this.getById(userId, job.id);
  },

  async cancel(userId: string, jobId: string) {
    const job = await prisma.publishJob.findFirst({
      where: { id: jobId, post: { createdBy: userId } },
    });

    if (!job) {
      throw new NotFoundError('Publish job not found');
    }

    if (job.status !== 'QUEUED' && job.status !== 'SCHEDULED') {
      throw new ConflictError(
        `Only QUEUED or SCHEDULED jobs can be cancelled (current status: ${job.status})`,
      );
    }

    if (job.bullmqJobId) {
      await removeQueuedJobIfPresent(job.bullmqJobId);
    }

    await prisma.publishJob.update({
      where: { id: job.id },
      data: {
        status: 'CANCELLED',
        lastError: 'Cancelled manually by user',
      },
    });

    return this.getById(userId, job.id);
  },
};
