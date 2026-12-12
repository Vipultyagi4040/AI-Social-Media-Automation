import type { ApprovalAction, Platform, PostStatus, Prisma, VersionSource } from '@prisma/client';
import { prisma } from '../lib/prisma.js';

export const postRepository = {
  findByIdForUser(postId: string, userId: string) {
    return prisma.post.findFirst({
      where: { id: postId, createdBy: userId },
      include: {
        business: true,
        versions: {
          orderBy: [{ createdAt: 'desc' }, { versionNo: 'desc' }],
        },
        approvalEvents: {
          include: {
            actor: {
              select: { id: true, name: true, email: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
        publishJobs: {
          include: {
            jobAttempts: {
              orderBy: { attemptNo: 'asc' },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
  },

  findManyForUser(params: {
    userId: string;
    status?: PostStatus;
    platform?: Platform;
    search?: string;
    from?: Date;
    to?: Date;
    page: number;
    limit: number;
  }) {
    const where: Prisma.PostWhereInput = {
      createdBy: params.userId,
      ...(params.status ? { status: params.status } : {}),
      ...(params.platform
        ? {
            versions: {
              some: { platform: params.platform },
            },
          }
        : {}),
      ...(params.search
        ? {
            OR: [
              { topic: { contains: params.search, mode: 'insensitive' } },
              { targetAudience: { contains: params.search, mode: 'insensitive' } },
              { business: { name: { contains: params.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
      ...(params.from || params.to
        ? {
            createdAt: {
              ...(params.from ? { gte: params.from } : {}),
              ...(params.to ? { lte: params.to } : {}),
            },
          }
        : {}),
    };

    return Promise.all([
      prisma.post.findMany({
        where,
        include: {
          business: true,
          versions: {
            orderBy: [{ versionNo: 'desc' }, { createdAt: 'desc' }],
          },
          publishJobs: {
            orderBy: { createdAt: 'desc' },
          },
        },
        orderBy: { updatedAt: 'desc' },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      prisma.post.count({ where }),
    ]);
  },

  async createPostWithVersions(params: {
    businessId: string;
    createdBy: string;
    topic: string;
    targetAudience: string;
    tone: string;
    versions: Array<{
      platform: Platform;
      caption: string;
      hashtags: string[];
      cta: string;
      source: VersionSource;
      prompt: string | null;
      model: string | null;
      validationResult: Prisma.InputJsonValue;
    }>;
  }) {
    return prisma.$transaction(async (tx) => {
      const post = await tx.post.create({
        data: {
          businessId: params.businessId,
          createdBy: params.createdBy,
          topic: params.topic,
          targetAudience: params.targetAudience,
          tone: params.tone,
          status: 'DRAFT',
        },
      });

      let latestVersionId: string | null = null;
      for (const v of params.versions) {
        const createdVersion = await tx.postVersion.create({
          data: {
            postId: post.id,
            versionNo: 1,
            platform: v.platform,
            caption: v.caption,
            hashtags: v.hashtags,
            cta: v.cta,
            source: v.source,
            prompt: v.prompt,
            model: v.model,
            validationResult: v.validationResult,
          },
        });
        latestVersionId = createdVersion.id;
      }

      if (latestVersionId) {
        await tx.post.update({
          where: { id: post.id },
          data: { currentVersionId: latestVersionId },
        });
      }

      return tx.post.findUniqueOrThrow({
        where: { id: post.id },
        include: {
          business: true,
          versions: { orderBy: [{ createdAt: 'desc' }, { versionNo: 'desc' }] },
          approvalEvents: true,
          publishJobs: true,
        },
      });
    });
  },

  async getLatestVersionForPlatform(postId: string, platform: Platform) {
    return prisma.postVersion.findFirst({
      where: { postId, platform },
      orderBy: [{ versionNo: 'desc' }, { createdAt: 'desc' }],
    });
  },

  async addVersionAndRecordEvent(params: {
    postId: string;
    platform: Platform;
    caption: string;
    hashtags: string[];
    cta: string;
    source: VersionSource;
    prompt: string | null;
    model: string | null;
    validationResult: Prisma.InputJsonValue;
    actorId: string;
    nextStatus: PostStatus;
    eventAction?: ApprovalAction;
    eventComment?: string;
    cancelPendingJobs?: boolean;
  }) {
    return prisma.$transaction(async (tx) => {
      const latest = await tx.postVersion.findFirst({
        where: { postId: params.postId, platform: params.platform },
        orderBy: { versionNo: 'desc' },
      });

      const nextVersionNo = (latest?.versionNo ?? 0) + 1;
      const version = await tx.postVersion.create({
        data: {
          postId: params.postId,
          versionNo: nextVersionNo,
          platform: params.platform,
          caption: params.caption,
          hashtags: params.hashtags,
          cta: params.cta,
          source: params.source,
          prompt: params.prompt,
          model: params.model,
          validationResult: params.validationResult,
        },
      });

      await tx.post.update({
        where: { id: params.postId },
        data: {
          status: params.nextStatus,
          currentVersionId: version.id,
        },
      });

      if (params.eventAction) {
        await tx.approvalEvent.create({
          data: {
            postId: params.postId,
            versionId: version.id,
            actorId: params.actorId,
            action: params.eventAction,
            comment: params.eventComment ?? null,
            contentSnapshot: {
              platform: params.platform,
              versionNo: nextVersionNo,
              caption: params.caption,
              hashtags: params.hashtags,
              cta: params.cta,
            },
          },
        });
      }

      let cancelledBullmqIds: string[] = [];
      if (params.cancelPendingJobs) {
        const pendingJobs = await tx.publishJob.findMany({
          where: {
            postId: params.postId,
            status: { in: ['SCHEDULED', 'QUEUED'] },
          },
          select: { id: true, bullmqJobId: true },
        });
        cancelledBullmqIds = pendingJobs
          .map((j) => j.bullmqJobId)
          .filter((id): id is string => Boolean(id));

        if (pendingJobs.length > 0) {
          await tx.publishJob.updateMany({
            where: { id: { in: pendingJobs.map((j) => j.id) } },
            data: { status: 'CANCELLED', lastError: 'Cancelled because post content was edited after approval' },
          });
        }
      }

      return { version, cancelledBullmqIds };
    });
  },
};
