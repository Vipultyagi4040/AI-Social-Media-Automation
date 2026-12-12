import { Router } from 'express';
import { createBusinessSchema, updateBusinessSchema } from '@postpilot/shared';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { businessService } from '../services/businessService.js';

export const businessRouter = Router();

businessRouter.use(requireAuth);

businessRouter.get('/', async (req, res, next) => {
  try {
    const businesses = await businessService.list(req.user!.id);
    res.status(200).json({ businesses });
  } catch (err) {
    next(err);
  }
});

businessRouter.post('/', validateBody(createBusinessSchema), async (req, res, next) => {
  try {
    const business = await businessService.create(req.user!.id, req.body);
    res.status(201).json({ business });
  } catch (err) {
    next(err);
  }
});

businessRouter.patch('/:id', validateBody(updateBusinessSchema), async (req, res, next) => {
  try {
    const business = await businessService.update(req.user!.id, req.params.id!, req.body);
    res.status(200).json({ business });
  } catch (err) {
    next(err);
  }
});
