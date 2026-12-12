import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { dashboardService } from '../services/dashboardService.js';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);

dashboardRouter.get('/stats', async (req, res, next) => {
  try {
    const stats = await dashboardService.getStats(req.user!.id);
    res.status(200).json(stats);
  } catch (err) {
    next(err);
  }
});
