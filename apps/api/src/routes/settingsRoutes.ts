import { Router } from 'express';
import { mockSettingsSchema } from '@postpilot/shared';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { getMockProviderConfig, setMockProviderConfig } from '../services/queueService.js';

export const settingsRouter = Router();

settingsRouter.use(requireAuth);

settingsRouter.get('/mock', async (_req, res, next) => {
  try {
    const config = await getMockProviderConfig();
    res.status(200).json({
      provider: env.PUBLISH_PROVIDER === 'meta' && env.META_PAGE_ACCESS_TOKEN ? 'meta' : 'mock',
      llmProvider: env.LLM_PROVIDER,
      ...config,
    });
  } catch (err) {
    next(err);
  }
});

settingsRouter.patch('/mock', validateBody(mockSettingsSchema), async (req, res, next) => {
  try {
    const updated = await setMockProviderConfig(req.body);
    res.status(200).json({
      provider: env.PUBLISH_PROVIDER === 'meta' && env.META_PAGE_ACCESS_TOKEN ? 'meta' : 'mock',
      ...updated,
    });
  } catch (err) {
    next(err);
  }
});
