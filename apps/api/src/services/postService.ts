import {
  canPublishPost,
  canTransitionPost,
  type Platform,
  type PostStatus,
  type ValidationResult,
} from '@postpilot/shared';
import type { Prisma } from '@prisma/client';
import {
  ClaimsBlockedError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../lib/errors.js';
import { prisma } from '../lib/prisma.js';
import { businessRepository } from '../repositories/businessRepository.js';
import { postRepository } from '../repositories/postRepository.js';
import {
  generateCaptionVariants,
  orchestratePostGeneration,
  regeneratePlatformField,
} from './aiOrchestrator.js';
import { validateContentClaims } from './claimsValidatorService.js';
import type { LlmClient } from './llmClient.js';
import {
  computePublishIdempotencyKey,
  enqueuePublishJob,
  removeQueuedJobIfPresent,
} from './queueService.js';
import { env } from '../config/env.js';

function serializePost(post: NonNullable<Awaited<ReturnType<typeof postRepository.findByIdForUser>>>) {
  return {
    ...post,
    createdAt: post.createdAt.toISOString(),
    updatedAt: post.updatedAt.toISOString(),
    business: post.business
      ? { ...post.business, createdAt: post.business.createdAt.toISOString() }
      : undefined,
    versions: post.versions.map((v) => ({
      ...v,
      validationResult: v.validationResult as unknown as ValidationResult,
      createdAt: v.createdAt.toISOString(),
    })),
    approvalEvents: post.approvalEvents.map((e) => ({
      ...e,
      actorName: e.actor?.name,
      createdAt: e.createdAt.toISOString(),
    })),
    publishJobs: post.publishJobs.map((j) => ({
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
    })),
  };
}

export const postService = {
  async generate(
    userId: string,
    input: {
      businessId?: string;
      businessName: string;
      industry: string;
      description: string;
      topic: string;
      targetAudience: string;
      tone: string;
      platforms: Platform[];
    },
    llmClient?: LlmClient,
  ) {
    let business = input.businessId
      ? await businessRepository.findByIdForUser(input.businessId, userId)
      : await businessRepository.findByNameForUser(input.businessName, userId);

    if (input.businessId && !business) {
      throw new NotFoundError('Selected brand profile not found');
    }

    // Run AI orchestration BEFORE creating any DB records (AI-9: never save an empty draft)
    const generatedDrafts = await orchestratePostGeneration(
      {
        businessName: input.businessName,
        industry: input.industry,
        description: input.description,
        topic: input.topic,
        targetAudience: input.targetAudience,
        tone: input.tone,
        platforms: input.platforms,
      },
      llmClient,
    );

    if (!business) {
      business = await businessRepository.create({
        userId,
        name: input.businessName,
        industry: input.industry,
        description: input.description,
        defaultTone: input.tone,
      });
    }

    const created = await postRepository.createPostWithVersions({
      businessId: business.id,
      createdBy: userId,
      topic: input.topic,
      targetAudience: input.targetAudience,
      tone: input.tone,
      versions: generatedDrafts.map((d) => ({
        platform: d.platform,
        caption: d.caption,
        hashtags: d.hashtags,
        cta: d.cta,
        source: 'AI',
        prompt: d.prompt,
        model: d.model,
        validationResult: d.validationResult as unknown as Prisma.InputJsonValue,
      })),
    });

    const fullPost = await postRepository.findByIdForUser(created.id, userId);
    return serializePost(fullPost!);
  },

  async list(
    userId: string,
    query: {
      status?: PostStatus;
      platform?: Platform;
      search?: string;
      from?: string;
      to?: string;
      page: number;
      limit: number;
    },
  ) {
    const [items, total] = await postRepository.findManyForUser({
      userId,
      status: query.status,
      platform: query.platform,
      search: query.search,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      page: query.page,
      limit: query.limit,
    });

    return {
      posts: items.map((p) => ({
        ...p,
        createdAt: p.createdAt.toISOString(),
        updatedAt: p.updatedAt.toISOString(),
        business: { ...p.business, createdAt: p.business.createdAt.toISOString() },
        versions: p.versions.map((v) => ({
          ...v,
          validationResult: v.validationResult as unknown as ValidationResult,
          createdAt: v.createdAt.toISOString(),
        })),
        publishJobs: p.publishJobs.map((j) => ({
          ...j,
          scheduledFor: j.scheduledFor ? j.scheduledFor.toISOString() : null,
          publishedAt: j.publishedAt ? j.publishedAt.toISOString() : null,
          createdAt: j.createdAt.toISOString(),
          updatedAt: j.updatedAt.toISOString(),
        })),
      })),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getById(userId: string, postId: string) {
    const post = await postRepository.findByIdForUser(postId, userId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }
    return serializePost(post);
  },

  async regenerate(
    userId: string,
    postId: string,
    input: {
      scope: 'all' | 'caption' | 'hashtags' | 'cta';
      platform: Platform;
      instruction?: string;
    },
    llmClient?: LlmClient,
  ) {
    const post = await postRepository.findByIdForUser(postId, userId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const latestVersion = await postRepository.getLatestVersionForPlatform(postId, input.platform);
    if (!latestVersion) {
      throw new NotFoundError(`No version exists for platform ${input.platform}`);
    }

    const regenerated = await regeneratePlatformField(
      {
        businessName: post.business.name,
        industry: post.business.industry,
        description: post.business.description,
        topic: post.topic,
        targetAudience: post.targetAudience,
        tone: post.tone,
        platform: input.platform,
        scope: input.scope,
        instruction: input.instruction,
        current: {
          caption: latestVersion.caption,
          hashtags: latestVersion.hashtags,
          cta: latestVersion.cta,
        },
      },
      llmClient,
    );

    const wasApproved = post.status === 'APPROVED';
    const nextStatus: PostStatus = wasApproved ? 'PENDING_APPROVAL' : 'DRAFT';

    const { cancelledBullmqIds } = await postRepository.addVersionAndRecordEvent({
      postId,
      platform: input.platform,
      caption: regenerated.caption,
      hashtags: regenerated.hashtags,
      cta: regenerated.cta,
      source: 'AI',
      prompt: regenerated.prompt,
      model: regenerated.model,
      validationResult: regenerated.validationResult as unknown as Prisma.InputJsonValue,
      actorId: userId,
      nextStatus,
      eventAction: 'EDITED',
      eventComment: `AI regenerated (${input.scope})${input.instruction ? `: ${input.instruction}` : ''}`,
      cancelPendingJobs: wasApproved,
    });

    await Promise.all(cancelledBullmqIds.map((id) => removeQueuedJobIfPresent(id)));

    const updated = await postRepository.findByIdForUser(postId, userId);
    return serializePost(updated!);
  },

  async edit(
    userId: string,
    postId: string,
    input: {
      platform: Platform;
      caption: string;
      hashtags: string[];
      cta: string;
    },
    llmClient?: LlmClient,
  ) {
    const post = await postRepository.findByIdForUser(postId, userId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const validationResult = await validateContentClaims({
      caption: input.caption,
      hashtags: input.hashtags,
      cta: input.cta,
      businessName: post.business.name,
      industry: post.business.industry,
      businessDescription: post.business.description,
      llmClient,
    });

    // AP-4: If content is edited after approval, status resets to PENDING_APPROVAL and queued jobs cancelled
    const wasApproved = post.status === 'APPROVED';
    const nextStatus: PostStatus = wasApproved ? 'PENDING_APPROVAL' : 'DRAFT';

    const { cancelledBullmqIds } = await postRepository.addVersionAndRecordEvent({
      postId,
      platform: input.platform,
      caption: input.caption,
      hashtags: input.hashtags,
      cta: input.cta,
      source: 'MANUAL',
      prompt: null,
      model: null,
      validationResult: validationResult as unknown as Prisma.InputJsonValue,
      actorId: userId,
      nextStatus,
      eventAction: 'EDITED',
      eventComment: wasApproved
        ? `Edited ${input.platform} copy after approval — prior approval invalidated`
        : `Edited ${input.platform} copy manually`,
      cancelPendingJobs: wasApproved,
    });

    await Promise.all(cancelledBullmqIds.map((id) => removeQueuedJobIfPresent(id)));

    const updated = await postRepository.findByIdForUser(postId, userId);
    return serializePost(updated!);
  },

  async validate(userId: string, postId: string, llmClient?: LlmClient) {
    const post = await postRepository.findByIdForUser(postId, userId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const platforms = Array.from(new Set(post.versions.map((v) => v.platform)));
    const results: Record<string, ValidationResult> = {};

    for (const platform of platforms) {
      const latest = post.versions.find((v) => v.platform === platform);
      if (!latest) continue;

      const validation = await validateContentClaims({
        caption: latest.caption,
        hashtags: latest.hashtags,
        cta: latest.cta,
        businessName: post.business.name,
        industry: post.business.industry,
        businessDescription: post.business.description,
        llmClient,
      });

      await prisma.postVersion.update({
        where: { id: latest.id },
        data: { validationResult: validation as unknown as Prisma.InputJsonValue },
      });
      results[platform] = validation;
    }

    const updated = await postRepository.findByIdForUser(postId, userId);
    return {
      validationResults: results,
      post: serializePost(updated!),
    };
  },

  async submitForApproval(userId: string, postId: string) {
    const post = await postRepository.findByIdForUser(postId, userId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    if (!canTransitionPost(post.status, 'PENDING_APPROVAL')) {
      throw new ConflictError(`Cannot submit post from status ${post.status}`);
    }

    const latestVersion = post.versions[0];
    if (!latestVersion) {
      throw new ConflictError('Post has no generated content version to submit');
    }

    await prisma.$transaction(async (tx) => {
      await tx.post.update({
        where: { id: postId },
        data: { status: 'PENDING_APPROVAL' },
      });

      await tx.approvalEvent.create({
        data: {
          postId,
          versionId: latestVersion.id,
          actorId: userId,
          action: 'SUBMITTED',
          comment: 'Submitted for human review and approval',
          contentSnapshot: {
            platform: latestVersion.platform,
            versionNo: latestVersion.versionNo,
            caption: latestVersion.caption,
            hashtags: latestVersion.hashtags,
            cta: latestVersion.cta,
          },
        },
      });
    });

    const updated = await postRepository.findByIdForUser(postId, userId);
    return serializePost(updated!);
  },

  async approve(userId: string, postId: string, overrideReason?: string) {
    const post = await postRepository.findByIdForUser(postId, userId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    if (post.status !== 'PENDING_APPROVAL' && post.status !== 'DRAFT') {
      throw new ConflictError(`Cannot approve post from status ${post.status}`);
    }

    const platforms = Array.from(new Set(post.versions.map((v) => v.platform)));
    const latestVersions = platforms
      .map((platform) => post.versions.find((v) => v.platform === platform))
      .filter((v): v is NonNullable<typeof v> => Boolean(v));

    if (latestVersions.length === 0) {
      throw new ConflictError('Post has no content versions to approve');
    }

    const blockingFlags = latestVersions.flatMap((v) => {
      const val = v.validationResult as unknown as ValidationResult | undefined;
      if (!val?.blocked) return [];
      return val.flags
        .filter((f) => f.severity === 'high')
        .map((f) => ({ platform: v.platform, ...f }));
    });

    if (blockingFlags.length > 0 && !overrideReason) {
      throw new ClaimsBlockedError(
        'High-severity unsupported claims block approval. Edit the post or provide an explicit override justification.',
        blockingFlags,
      );
    }

    const targetVersion = latestVersions[0]!;

    await prisma.$transaction(async (tx) => {
      await tx.post.update({
        where: { id: postId },
        data: { status: 'APPROVED' },
      });

      if (blockingFlags.length > 0 && overrideReason) {
        await tx.approvalEvent.create({
          data: {
            postId,
            versionId: targetVersion.id,
            actorId: userId,
            action: 'OVERRIDE',
            comment: overrideReason,
            contentSnapshot: {
              overriddenClaims: blockingFlags,
            },
          },
        });
      }

      await tx.approvalEvent.create({
        data: {
          postId,
          versionId: targetVersion.id,
          actorId: userId,
          action: 'APPROVED',
          comment: overrideReason
            ? `Approved with compliance override: ${overrideReason}`
            : 'Approved for publishing',
          contentSnapshot: {
            platforms: latestVersions.map((v) => ({
              platform: v.platform,
              versionNo: v.versionNo,
              caption: v.caption,
              hashtags: v.hashtags,
              cta: v.cta,
            })),
          },
        },
      });
    });

    const updated = await postRepository.findByIdForUser(postId, userId);
    return serializePost(updated!);
  },

  async reject(userId: string, postId: string, reason: string) {
    const post = await postRepository.findByIdForUser(postId, userId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const latestVersion = post.versions[0];
    if (!latestVersion) {
      throw new ConflictError('Post has no content versions');
    }

    await prisma.$transaction(async (tx) => {
      await tx.post.update({
        where: { id: postId },
        data: { status: 'REJECTED' },
      });

      await tx.approvalEvent.create({
        data: {
          postId,
          versionId: latestVersion.id,
          actorId: userId,
          action: 'REJECTED',
          comment: reason,
          contentSnapshot: {
            platform: latestVersion.platform,
            versionNo: latestVersion.versionNo,
            caption: latestVersion.caption,
          },
        },
      });
    });

    const updated = await postRepository.findByIdForUser(postId, userId);
    return serializePost(updated!);
  },

  async getHistory(userId: string, postId: string) {
    const post = await postRepository.findByIdForUser(postId, userId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }
    return post.approvalEvents.map((e) => ({
      ...e,
      actorName: e.actor?.name,
      createdAt: e.createdAt.toISOString(),
    }));
  },

  async generateVariants(
    userId: string,
    postId: string,
    input: { platform: Platform; count: number },
    llmClient?: LlmClient,
  ) {
    const post = await postRepository.findByIdForUser(postId, userId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const latestVersion = await postRepository.getLatestVersionForPlatform(postId, input.platform);
    if (!latestVersion) {
      throw new NotFoundError(`No version exists for platform ${input.platform}`);
    }

    return generateCaptionVariants(
      {
        businessName: post.business.name,
        industry: post.business.industry,
        description: post.business.description,
        topic: post.topic,
        targetAudience: post.targetAudience,
        tone: post.tone,
        platform: input.platform,
        count: input.count,
        hashtags: latestVersion.hashtags,
      },
      llmClient,
    );
  },

  async exportAuditCsv(userId: string, postId: string): Promise<string> {
    const post = await postRepository.findByIdForUser(postId, userId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    const csvCell = (val: unknown): string => {
      const str = val === null || val === undefined ? '' : String(val);
      // Prevent CSV spreadsheet formula injection
      const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${safe.replace(/"/g, '""')}"`;
    };

    const headers = [
      'Timestamp (UTC)',
      'Post ID',
      'Topic',
      'Current Status',
      'Action',
      'Actor Name',
      'Actor Email',
      'Version ID',
      'Comment',
      'Content Snapshot',
    ];

    const rows = post.approvalEvents.map((ev) => [
      ev.createdAt.toISOString(),
      post.id,
      post.topic,
      post.status,
      ev.action,
      ev.actor?.name ?? '',
      ev.actor?.email ?? '',
      ev.versionId,
      ev.comment ?? '',
      ev.contentSnapshot ? JSON.stringify(ev.contentSnapshot) : '',
    ]);

    return [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join(
      '\r\n',
    );
  },

  async publish(
    userId: string,
    postId: string,
    input: {
      platforms: Platform[];
      mode: 'now' | 'schedule';
      scheduledFor?: string;
    },
  ) {
    const post = await postRepository.findByIdForUser(postId, userId);
    if (!post) {
      throw new NotFoundError('Post not found');
    }

    // AP-3: Publishing is only possible when status = APPROVED
    if (!canPublishPost(post.status)) {
      throw new ForbiddenError(
        `Post must be APPROVED before publishing (current status: ${post.status})`,
        'POST_NOT_APPROVED',
      );
    }

    const scheduledDate =
      input.mode === 'schedule' && input.scheduledFor ? new Date(input.scheduledFor) : null;
    const uniquePlatforms = Array.from(new Set(input.platforms));
    const providerName =
      env.PUBLISH_PROVIDER === 'meta' && env.META_PAGE_ACCESS_TOKEN ? 'meta' : 'mock';

    const jobs: Array<{
      id: string;
      postId: string;
      versionId: string;
      platform: Platform;
      status: string;
      scheduledFor: string | null;
      idempotencyKey: string;
      attempts: number;
      maxAttempts: number;
      lastError: string | null;
      bullmqJobId: string | null;
      provider: string;
      providerPostId: string | null;
      publishedAt: string | null;
      createdAt: string;
      updatedAt: string;
    }> = [];
    let anyDuplicate = false;

    for (const platform of uniquePlatforms) {
      const latestVersion = post.versions.find((v) => v.platform === platform);
      if (!latestVersion) {
        throw new NotFoundError(`No content version exists for ${platform}`);
      }

      const idempotencyKey = computePublishIdempotencyKey({
        postId,
        platform,
        versionId: latestVersion.id,
        scheduledFor: scheduledDate,
      });

      // Check existing job first (Layer 2 Idempotency)
      const existingJob = await prisma.publishJob.findUnique({
        where: { idempotencyKey },
      });

      if (existingJob) {
        anyDuplicate = true;
        jobs.push({
          ...existingJob,
          scheduledFor: existingJob.scheduledFor ? existingJob.scheduledFor.toISOString() : null,
          publishedAt: existingJob.publishedAt ? existingJob.publishedAt.toISOString() : null,
          createdAt: existingJob.createdAt.toISOString(),
          updatedAt: existingJob.updatedAt.toISOString(),
        });
        continue;
      }

      const initialStatus = scheduledDate ? 'SCHEDULED' : 'QUEUED';

      let createdJob;
      try {
        createdJob = await prisma.publishJob.create({
          data: {
            postId,
            versionId: latestVersion.id,
            platform,
            status: initialStatus,
            scheduledFor: scheduledDate,
            idempotencyKey,
            maxAttempts: 4,
            provider: providerName,
          },
        });
      } catch (err) {
        // Handle race condition on DB unique constraint P2002
        const raceExisting = await prisma.publishJob.findUnique({
          where: { idempotencyKey },
        });
        if (raceExisting) {
          anyDuplicate = true;
          jobs.push({
            ...raceExisting,
            scheduledFor: raceExisting.scheduledFor ? raceExisting.scheduledFor.toISOString() : null,
            publishedAt: raceExisting.publishedAt ? raceExisting.publishedAt.toISOString() : null,
            createdAt: raceExisting.createdAt.toISOString(),
            updatedAt: raceExisting.updatedAt.toISOString(),
          });
          continue;
        }
        throw err;
      }

      const bullmqJobId = await enqueuePublishJob(
        {
          publishJobId: createdJob.id,
          postId,
          versionId: latestVersion.id,
          platform,
          idempotencyKey,
        },
        scheduledDate,
      );

      const updatedJob = await prisma.publishJob.update({
        where: { id: createdJob.id },
        data: { bullmqJobId },
      });

      jobs.push({
        ...updatedJob,
        scheduledFor: updatedJob.scheduledFor ? updatedJob.scheduledFor.toISOString() : null,
        publishedAt: updatedJob.publishedAt ? updatedJob.publishedAt.toISOString() : null,
        createdAt: updatedJob.createdAt.toISOString(),
        updatedAt: updatedJob.updatedAt.toISOString(),
      });
    }

    return {
      deduplicated: anyDuplicate,
      jobs,
    };
  },
};
