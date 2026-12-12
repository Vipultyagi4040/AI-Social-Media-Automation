import { Router } from 'express';
import { listJobsQuerySchema } from '@postpilot/shared';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { jobService } from '../services/jobService.js';

export const jobRouter = Router();

jobRouter.use(requireAuth);

jobRouter.get('/', validateQuery(listJobsQuerySchema), async (req, res, next) => {
  try {
    const query = req.query as unknown as {
      status?: 'SCHEDULED' | 'QUEUED' | 'PROCESSING' | 'PUBLISHED' | 'FAILED' | 'CANCELLED';
      platform?: 'FACEBOOK' | 'INSTAGRAM';
      postId?: string;
      page: number;
      limit: number;
    };
    const result = await jobService.list(req.user!.id, query);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
});

jobRouter.get('/:id', async (req, res, next) => {
  try {
    const job = await jobService.getById(req.user!.id, req.params.id!);
    res.status(200).json({ job });
  } catch (err) {
    next(err);
  }
});

jobRouter.post('/:id/retry', async (req, res, next) => {
  try {
    const job = await jobService.retry(req.user!.id, req.params.id!);
    res.status(200).json({ job });
  } catch (err) {
    next(err);
  }
});

jobRouter.post('/:id/cancel', async (req, res, next) => {
  try {
    const job = await jobService.cancel(req.user!.id, req.params.id!);
    res.status(200).json({ job });
  } catch (err) {
    next(err);
  }
});
