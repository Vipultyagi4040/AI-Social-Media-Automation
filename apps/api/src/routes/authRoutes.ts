import { Router, type Request } from 'express';
import { loginSchema, registerSchema } from '@postpilot/shared';
import { AUTH_COOKIE_NAME, requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { authService } from '../services/authService.js';

export const authRouter = Router();

function buildCookieOptions(req: Request) {
  const isHttps = req.secure || req.header('x-forwarded-proto') === 'https';
  return {
    httpOnly: true,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    secure: isHttps,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  };
}

authRouter.post('/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const { email, password, name } = req.body as {
      email: string;
      password: string;
      name?: string;
    };
    const result = await authService.register(email, password, name);

    res.cookie(AUTH_COOKIE_NAME, result.token, buildCookieOptions(req));

    res.status(201).json({ user: result.user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body as { email: string; password: string };
    const result = await authService.login(email, password);

    res.cookie(AUTH_COOKIE_NAME, result.token, buildCookieOptions(req));

    res.status(200).json({ user: result.user });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (req, res) => {
  const opts = buildCookieOptions(req);
  res.clearCookie(AUTH_COOKIE_NAME, {
    path: opts.path,
    sameSite: opts.sameSite,
    secure: opts.secure,
  });
  res.status(200).json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await authService.getCurrentUser(req.user!.id);
    res.status(200).json({ user });
  } catch (err) {
    next(err);
  }
});
