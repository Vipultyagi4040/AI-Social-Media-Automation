import type { DashboardStatsDTO } from '@postpilot/shared';
import { prisma } from '../lib/prisma.js';

export const dashboardService = {
  async getStats(userId: string): Promise<DashboardStatsDTO> {
    const [
      totalPosts,
      pendingApproval,
      scheduledPosts,
      publishedPosts,
      failedJobs,
      queuedOrScheduled,
      recentJobs,
      recentApprovals,
      last14DaysJobs,
    ] = await Promise.all([
      prisma.post.count({ where: { createdBy: userId } }),
      prisma.post.count({ where: { createdBy: userId, status: 'PENDING_APPROVAL' } }),
      prisma.publishJob.count({
        where: { post: { createdBy: userId }, status: 'SCHEDULED' },
      }),
      prisma.publishJob.count({
        where: { post: { createdBy: userId }, status: 'PUBLISHED' },
      }),
      prisma.publishJob.count({
        where: { post: { createdBy: userId }, status: 'FAILED' },
      }),
      prisma.publishJob.count({
        where: {
          post: { createdBy: userId },
          status: { in: ['QUEUED', 'SCHEDULED', 'PROCESSING'] },
        },
      }),
      prisma.publishJob.findMany({
        where: { post: { createdBy: userId } },
        include: { post: true },
        orderBy: { updatedAt: 'desc' },
        take: 6,
      }),
      prisma.approvalEvent.findMany({
        where: { post: { createdBy: userId } },
        include: { post: true },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      prisma.publishJob.findMany({
        where: {
          post: { createdBy: userId },
          status: { in: ['PUBLISHED', 'FAILED'] },
          updatedAt: {
            gte: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000),
          },
        },
        select: {
          status: true,
          publishedAt: true,
          updatedAt: true,
        },
      }),
    ]);

    // Build 7-day daily chart series
    const dayBuckets = new Map<string, { published: number; failed: number }>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      dayBuckets.set(key, { published: 0, failed: 0 });
    }

    for (const job of last14DaysJobs) {
      const key = (job.publishedAt ?? job.updatedAt).toISOString().slice(0, 10);
      const bucket = dayBuckets.get(key);
      if (!bucket) continue;
      if (job.status === 'PUBLISHED') bucket.published += 1;
      if (job.status === 'FAILED') bucket.failed += 1;
    }

    const postsPerDay = Array.from(dayBuckets.entries()).map(([date, counts]) => ({
      date,
      published: counts.published,
      failed: counts.failed,
    }));

    const recentActivity = [
      ...recentJobs.map((j) => ({
        id: `job_${j.id}`,
        type: 'JOB' as const,
        title: `${j.platform} job ${j.status.toLowerCase()}`,
        subtitle: j.post.topic,
        status: j.status,
        timestamp: j.updatedAt.toISOString(),
        postId: j.postId,
      })),
      ...recentApprovals.map((a) => ({
        id: `apr_${a.id}`,
        type: 'APPROVAL' as const,
        title: `Post ${a.action.toLowerCase()}`,
        subtitle: a.comment || a.post.topic,
        status: a.action,
        timestamp: a.createdAt.toISOString(),
        postId: a.postId,
      })),
    ]
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
      .slice(0, 8);

    return {
      kpis: {
        totalPosts,
        scheduledPosts,
        publishedPosts,
        failedJobs,
        pendingApproval,
      },
      postsPerDay,
      successVsFailure: {
        published: publishedPosts,
        failed: failedJobs,
        queuedOrScheduled,
      },
      recentActivity,
    };
  },
};
