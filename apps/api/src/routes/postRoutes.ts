import { Router } from 'express';
import {
  approvePostSchema,
  editPostSchema,
  generatePostSchema,
  generateVariantsSchema,
  listPostsQuerySchema,
  publishPostSchema,
  regeneratePostSchema,
  rejectPostSchema,
} from '@postpilot/shared';
import { requireAuth } from '../middleware/auth.js';
import { aiGenerateRateLimiter } from '../middleware/rateLimit.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { postService } from '../services/postService.js';

export const postRouter = Router();

postRouter.use(requireAuth);

postRouter.get('/', validateQuery(listPostsQuerySchema), async (req, res, next) => {
  try {
    const query = req.query as unknown as {
      status?: 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
      platform?: 'FACEBOOK' | 'INSTAGRAM';
      search?: string;
      from?: string;
      to?: string;
      page: number;
      limit: number;
    };
    const result = await postService.list(req.user!.id, query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

postRouter.post(
  '/generate',
  aiGenerateRateLimiter,
  validateBody(generatePostSchema),
  async (req, res, next) => {
    try {
      const post = await postService.generate(req.user!.id, req.body);
      res.status(201).json({ post });
    } catch (err) {
      next(err);
    }
  },
);

postRouter.get('/:id', async (req, res, next) => {
  try {
    const post = await postService.getById(req.user!.id, req.params.id!);
    res.status(200).json({ post });
  } catch (err) {
    next(err);
  }
});

postRouter.post(
  '/:id/regenerate',
  aiGenerateRateLimiter,
  validateBody(regeneratePostSchema),
  async (req, res, next) => {
    try {
      const post = await postService.regenerate(req.user!.id, req.params.id!, req.body);
      res.status(200).json({ post });
    } catch (err) {
      next(err);
    }
  },
);

postRouter.post(
  '/:id/variants',
  aiGenerateRateLimiter,
  validateBody(generateVariantsSchema),
  async (req, res, next) => {
    try {
      const result = await postService.generateVariants(req.user!.id, req.params.id!, req.body);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  },
);

postRouter.patch('/:id', validateBody(editPostSchema), async (req, res, next) => {
  try {
    const post = await postService.edit(req.user!.id, req.params.id!, req.body);
    res.status(200).json({ post });
  } catch (err) {
    next(err);
  }
});

postRouter.post('/:id/validate', async (req, res, next) => {
  try {
    const result = await postService.validate(req.user!.id, req.params.id!);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

postRouter.post('/:id/submit', async (req, res, next) => {
  try {
    const post = await postService.submitForApproval(req.user!.id, req.params.id!);
    res.status(200).json({ post });
  } catch (err) {
    next(err);
  }
});

postRouter.post('/:id/approve', validateBody(approvePostSchema), async (req, res, next) => {
  try {
    const { overrideReason } = req.body as { overrideReason?: string };
    const post = await postService.approve(req.user!.id, req.params.id!, overrideReason);
    res.status(200).json({ post });
  } catch (err) {
    next(err);
  }
});

postRouter.post('/:id/reject', validateBody(rejectPostSchema), async (req, res, next) => {
  try {
    const { reason } = req.body as { reason: string };
    const post = await postService.reject(req.user!.id, req.params.id!, reason);
    res.status(200).json({ post });
  } catch (err) {
    next(err);
  }
});

postRouter.get('/:id/history', async (req, res, next) => {
  try {
    const history = await postService.getHistory(req.user!.id, req.params.id!);
    res.status(200).json({ history });
  } catch (err) {
    next(err);
  }
});

postRouter.get('/:id/history/export', async (req, res, next) => {
  try {
    const csv = await postService.exportAuditCsv(req.user!.id, req.params.id!);
    const safeId = req.params.id!.replace(/[^a-zA-Z0-9_-]/g, '');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="post-${safeId}-audit.csv"`);
    res.status(200).send(csv);
  } catch (err) {
    next(err);
  }
});

postRouter.post('/:id/publish', validateBody(publishPostSchema), async (req, res, next) => {
  try {
    const result = await postService.publish(req.user!.id, req.params.id!, req.body);
    // Section 5.5 #2: A second request with the same key returns HTTP 200 with the original job
    const statusCode = result.deduplicated ? 200 : 202;
    res.status(statusCode).json(result);
  } catch (err) {
    next(err);
  }
});
