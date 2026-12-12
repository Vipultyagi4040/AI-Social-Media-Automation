import bcrypt from 'bcryptjs';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as QueueServiceModule from '../src/services/queueService.js';
import { computePublishIdempotencyKey } from '../src/services/queueService.js';

const state = vi.hoisted(() => ({
  userId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  otherUserId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  postId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  businessId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  versionId: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  jobId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
  passwordHash: '',
  currentPost: null as Record<string, unknown> | null,
  jobs: [] as Array<Record<string, unknown>>,
}));

const prismaMocks = vi.hoisted(() => ({
  userFindUnique: vi.fn(),
  postFindFirst: vi.fn(),
  postUpdate: vi.fn(),
  postVersionFindFirst: vi.fn(),
  postVersionCreate: vi.fn(),
  approvalEventCreate: vi.fn(),
  publishJobFindUnique: vi.fn(),
  publishJobFindMany: vi.fn(),
  publishJobCreate: vi.fn(),
  publishJobUpdate: vi.fn(),
  publishJobUpdateMany: vi.fn(),
  transaction: vi.fn(),
}));

const queueMocks = vi.hoisted(() => ({
  enqueuePublishJob: vi.fn().mockResolvedValue('bullmq-job-1'),
  removeQueuedJobIfPresent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/lib/prisma.js', () => ({
  prisma: {
    $transaction: prismaMocks.transaction,
    $queryRaw: vi.fn().mockResolvedValue([{ '?column?': 1 }]),
    user: { findUnique: prismaMocks.userFindUnique },
    post: { findFirst: prismaMocks.postFindFirst, update: prismaMocks.postUpdate },
    postVersion: {
      findFirst: prismaMocks.postVersionFindFirst,
      create: prismaMocks.postVersionCreate,
    },
    approvalEvent: { create: prismaMocks.approvalEventCreate },
    publishJob: {
      findUnique: prismaMocks.publishJobFindUnique,
      findMany: prismaMocks.publishJobFindMany,
      create: prismaMocks.publishJobCreate,
      update: prismaMocks.publishJobUpdate,
      updateMany: prismaMocks.publishJobUpdateMany,
    },
  },
}));

vi.mock('../src/services/queueService.js', async (importOriginal) => {
  const actual = await importOriginal<typeof QueueServiceModule>();
  return {
    ...actual,
    enqueuePublishJob: queueMocks.enqueuePublishJob,
    removeQueuedJobIfPresent: queueMocks.removeQueuedJobIfPresent,
  };
});

import { createApp } from '../src/app.js';

function makePost(overrides: Partial<Record<string, unknown>> = {}) {
  const now = new Date();
  return {
    id: state.postId,
    businessId: state.businessId,
    topic: 'Autumn Roast Launch',
    targetAudience: 'Coffee lovers',
    tone: 'friendly',
    status: 'DRAFT',
    currentVersionId: state.versionId,
    createdBy: state.userId,
    createdAt: now,
    updatedAt: now,
    business: {
      id: state.businessId,
      userId: state.userId,
      name: 'Verdant Roast',
      industry: 'Coffee',
      description: 'Freshly roasted single-origin coffee in Portland.',
      defaultTone: 'friendly',
      createdAt: now,
    },
    versions: [
      {
        id: state.versionId,
        postId: state.postId,
        versionNo: 1,
        platform: 'FACEBOOK',
        caption: 'Fresh roasted single-origin beans now available.',
        hashtags: ['#coffee', '#portland', '#roastery', '#morning', '#brew'],
        cta: 'Order today',
        source: 'AI',
        prompt: 'prompt',
        model: 'mock',
        validationResult: {
          passed: true,
          blocked: false,
          summary: 'No unsupported claims detected.',
          flags: [],
          checkedAt: now.toISOString(),
        },
        createdAt: now,
      },
    ],
    approvalEvents: [],
    publishJobs: [],
    ...overrides,
  };
}

describe('API Integration & Security Tests', () => {
  const app = createApp();

  beforeEach(async () => {
    vi.clearAllMocks();
    if (!state.passwordHash) {
      state.passwordHash = await bcrypt.hash('Demo@12345', 8);
    }
    state.currentPost = makePost();
    state.jobs = [];

    prismaMocks.transaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) =>
      cb({
        post: { update: prismaMocks.postUpdate },
        postVersion: {
          findFirst: prismaMocks.postVersionFindFirst,
          create: prismaMocks.postVersionCreate,
        },
        approvalEvent: { create: prismaMocks.approvalEventCreate },
        publishJob: {
          findMany: prismaMocks.publishJobFindMany,
          updateMany: prismaMocks.publishJobUpdateMany,
        },
      }),
    );

    prismaMocks.userFindUnique.mockImplementation(async ({ where }: { where: { email?: string; id?: string } }) => {
      if (where.email === 'demo@postpilot.app' || where.id === state.userId) {
        return {
          id: state.userId,
          email: 'demo@postpilot.app',
          passwordHash: state.passwordHash,
          name: 'Demo User',
          createdAt: new Date(),
        };
      }
      return null;
    });

    prismaMocks.postFindFirst.mockImplementation(
      async ({ where }: { where: { id: string; createdBy: string } }) => {
        if (
          state.currentPost &&
          where.id === state.postId &&
          where.createdBy === state.userId
        ) {
          return state.currentPost;
        }
        return null;
      },
    );
  });

  async function loginCookie(): Promise<string[]> {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: 'demo@postpilot.app', password: 'Demo@12345' });
    expect(res.status).toBe(200);
    return res.headers['set-cookie'] as unknown as string[];
  }

  it('rejects unauthenticated requests with 401', async () => {
    const res = await request(app).get('/api/posts');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects invalid credentials with 401 and sets httpOnly cookie on valid login', async () => {
    const bad = await request(app)
      .post('/api/auth/login')
      .send({ email: 'demo@postpilot.app', password: 'wrong-password' });
    expect(bad.status).toBe(401);

    const good = await request(app)
      .post('/api/auth/login')
      .send({ email: 'demo@postpilot.app', password: 'Demo@12345' });
    expect(good.status).toBe(200);
    const cookies = (good.headers['set-cookie'] as unknown as string[]) ?? [];
    expect(cookies.some((c) => c.includes('postpilot_token=') && c.includes('HttpOnly'))).toBe(
      true,
    );
  });

  it('returns 400 with structured validation errors on invalid payloads', async () => {
    const cookies = await loginCookie();
    const res = await request(app)
      .post('/api/posts/generate')
      .set('Cookie', cookies)
      .send({ businessName: 'A', platforms: [] });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('blocks publishing with 403 when post is not APPROVED', async () => {
    const cookies = await loginCookie();
    state.currentPost = makePost({ status: 'DRAFT' });

    const res = await request(app)
      .post(`/api/posts/${state.postId}/publish`)
      .set('Cookie', cookies)
      .set('Idempotency-Key', 'test-key-1')
      .send({ platforms: ['FACEBOOK'], mode: 'now' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('POST_NOT_APPROVED');
  });

  it('blocks approval with 422 when high-severity claims exist unless overrideReason is provided', async () => {
    const cookies = await loginCookie();
    state.currentPost = makePost({
      status: 'PENDING_APPROVAL',
      versions: [
        {
          ...(makePost().versions as Array<Record<string, unknown>>)[0],
          validationResult: {
            passed: false,
            blocked: true,
            summary: 'Approval blocked: 1 high-severity claim.',
            flags: [
              {
                claim: '100% effective',
                reason: 'Absolute claim',
                severity: 'high',
                layer: 'rule',
              },
            ],
            checkedAt: new Date().toISOString(),
          },
        },
      ],
    });

    const blockedRes = await request(app)
      .post(`/api/posts/${state.postId}/approve`)
      .set('Cookie', cookies)
      .send({});
    expect(blockedRes.status).toBe(422);
    expect(blockedRes.body.error.code).toBe('CLAIMS_BLOCKED');

    prismaMocks.postUpdate.mockImplementation(async () => {
      state.currentPost = { ...state.currentPost!, status: 'APPROVED' };
      return state.currentPost;
    });

    const overrideRes = await request(app)
      .post(`/api/posts/${state.postId}/approve`)
      .set('Cookie', cookies)
      .send({ overrideReason: 'Reviewed and signed off by compliance team.' });
    expect(overrideRes.status).toBe(200);
    expect(prismaMocks.approvalEventCreate).toHaveBeenCalledTimes(2); // OVERRIDE + APPROVED
  });

  it('returns HTTP 200 with existing job on duplicate publish (idempotency)', async () => {
    const cookies = await loginCookie();
    state.currentPost = makePost({ status: 'APPROVED' });

    const key = computePublishIdempotencyKey({
      postId: state.postId,
      platform: 'FACEBOOK',
      versionId: state.versionId,
      scheduledFor: null,
    });

    const createdRecord = {
      id: state.jobId,
      postId: state.postId,
      versionId: state.versionId,
      platform: 'FACEBOOK',
      status: 'QUEUED',
      scheduledFor: null,
      idempotencyKey: key,
      attempts: 0,
      maxAttempts: 4,
      lastError: null,
      bullmqJobId: key,
      provider: 'mock',
      providerPostId: null,
      publishedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    prismaMocks.publishJobFindUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(createdRecord);
    prismaMocks.publishJobCreate.mockResolvedValueOnce(createdRecord);
    prismaMocks.publishJobUpdate.mockResolvedValueOnce(createdRecord);

    const first = await request(app)
      .post(`/api/posts/${state.postId}/publish`)
      .set('Cookie', cookies)
      .set('Idempotency-Key', 'click-1')
      .send({ platforms: ['FACEBOOK'], mode: 'now' });

    expect(first.status).toBe(202);
    expect(first.body.deduplicated).toBe(false);
    expect(queueMocks.enqueuePublishJob).toHaveBeenCalledTimes(1);

    const second = await request(app)
      .post(`/api/posts/${state.postId}/publish`)
      .set('Cookie', cookies)
      .set('Idempotency-Key', 'click-2')
      .send({ platforms: ['FACEBOOK'], mode: 'now' });

    expect(second.status).toBe(200);
    expect(second.body.deduplicated).toBe(true);
    expect(second.body.jobs[0].id).toBe(state.jobId);
    expect(queueMocks.enqueuePublishJob).toHaveBeenCalledTimes(1);
  });

  it('resets APPROVED status to PENDING_APPROVAL and cancels queued jobs on manual edit', async () => {
    const cookies = await loginCookie();
    state.currentPost = makePost({ status: 'APPROVED' });

    prismaMocks.postVersionFindFirst.mockResolvedValueOnce({ versionNo: 1 });
    prismaMocks.postVersionCreate.mockResolvedValueOnce({ id: 'new-version-id', versionNo: 2 });
    prismaMocks.publishJobFindMany.mockResolvedValueOnce([
      { id: state.jobId, bullmqJobId: 'bullmq-job-1' },
    ]);
    prismaMocks.postUpdate.mockImplementation(async ({ data }: { data: { status: string } }) => {
      state.currentPost = { ...state.currentPost!, status: data.status };
      return state.currentPost;
    });

    const res = await request(app)
      .patch(`/api/posts/${state.postId}`)
      .set('Cookie', cookies)
      .send({
        platform: 'FACEBOOK',
        caption: 'Updated compliant caption for our Portland coffee launch.',
        hashtags: ['#coffee', '#portland', '#roastery', '#morning', '#brew'],
        cta: 'Visit our roastery',
      });

    expect(res.status).toBe(200);
    expect(res.body.post.status).toBe('PENDING_APPROVAL');
    expect(prismaMocks.publishJobUpdateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'CANCELLED' }),
      }),
    );
    expect(queueMocks.removeQueuedJobIfPresent).toHaveBeenCalledWith('bullmq-job-1');
  });

  it('computes deterministic idempotency keys per post, platform, version, and schedule', () => {
    const k1 = computePublishIdempotencyKey({
      postId: state.postId,
      platform: 'FACEBOOK',
      versionId: state.versionId,
      scheduledFor: null,
    });
    const k2 = computePublishIdempotencyKey({
      postId: state.postId,
      platform: 'FACEBOOK',
      versionId: state.versionId,
      scheduledFor: null,
    });
    const k3 = computePublishIdempotencyKey({
      postId: state.postId,
      platform: 'INSTAGRAM',
      versionId: state.versionId,
      scheduledFor: null,
    });
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
    expect(k1).toHaveLength(64);
  });

  it('exports approval audit log as CSV with formula-injection neutralization', async () => {
    const cookies = await loginCookie();
    state.currentPost = makePost({
      status: 'APPROVED',
      approvalEvents: [
        {
          id: 'ev-1',
          postId: state.postId,
          versionId: state.versionId,
          actorId: state.userId,
          action: 'APPROVED',
          comment: '=HYPERLINK("http://evil.example","click")',
          contentSnapshot: { caption: 'Fresh roasted' },
          createdAt: new Date('2026-12-12T10:00:00.000Z'),
          actor: { id: state.userId, name: 'Demo User', email: 'demo@postpilot.app' },
        },
      ],
    });

    const res = await request(app)
      .get(`/api/posts/${state.postId}/history/export`)
      .set('Cookie', cookies);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain('Timestamp (UTC)');
    expect(res.text).toContain("'=HYPERLINK");
  });
});
