import { Router } from 'express';
import { listJobsQuerySchema } from '@postpilot/shared';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { jobService } from '../services/jobService.js';

export const jobRouter = Router();

jobRouter.use(requireAuth);

jobRouter.get('/stream', async (req, res, next) => {
  try {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const userId = req.user!.id;
    let lastPayload = '';
    let tickCount = 0;

    const pushJobs = async (force = false) => {
      try {
        const result = await jobService.list(userId, { page: 1, limit: 25 });
        const serialized = JSON.stringify(result.jobs);
        if (force || serialized !== lastPayload) {
          lastPayload = serialized;
          res.write(`event: jobs\ndata: ${serialized}\n\n`);
        } else if (tickCount % 7 === 0) {
          res.write(': keepalive\n\n');
        }
        tickCount += 1;
      } catch {
        // Ignore transient poll errors on open SSE stream
      }
    };

    await pushJobs(true);
    const timer = setInterval(() => {
      void pushJobs(false);
    }, 2000);

    req.on('close', () => {
      clearInterval(timer);
      res.end();
    });
  } catch (err) {
    next(err);
  }
});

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
