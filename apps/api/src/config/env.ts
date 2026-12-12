import { config as loadDotenv } from 'dotenv';
import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

const candidatePaths = [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../../.env'),
];
for (const envPath of candidatePaths) {
  if (existsSync(envPath)) {
    loadDotenv({ path: envPath });
    break;
  }
}

const WEAK_SECRET_PATTERNS = [
  /^change-me/i,
  /^replace-with/i,
  /^dev-jwt-secret/i,
  /^secret$/i,
  /^password$/i,
];

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1).optional(),
  REDIS_URL: z.string().min(1).optional(),
  JWT_SECRET: z.string().optional(),
  FRONTEND_URL: z.string().min(1).default('http://localhost:5173'),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),

  LLM_PROVIDER: z.enum(['anthropic', 'openai', 'gemini']).default('anthropic'),
  ANTHROPIC_API_KEY: z.string().optional().default(''),
  OPENAI_API_KEY: z.string().optional().default(''),
  GEMINI_API_KEY: z.string().optional().default(''),
  LLM_MODEL: z.string().optional().default(''),

  PUBLISH_PROVIDER: z.enum(['mock', 'meta']).default('mock'),
  MOCK_FAILURE_RATE: z.coerce.number().min(0).max(1).default(0.3),
  META_PAGE_ACCESS_TOKEN: z.string().optional().default(''),
  META_IG_USER_ID: z.string().optional().default(''),

  DEMO_USER_EMAIL: z.string().email().default('demo@postpilot.app'),
  DEMO_USER_PASSWORD: z.string().min(6).default('Demo@12345'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const raw = parsed.data;
const isProduction = raw.NODE_ENV === 'production';
const isWorkerProcess = process.argv[1]?.includes('worker') ?? false;

function resolveRequiredUrl(value: string | undefined, name: string, devFallback: string): string {
  if (value && value.trim().length > 0) {
    return value.trim();
  }
  if (isProduction) {
    console.error(`Startup aborted: ${name} is required in production.`);
    process.exit(1);
  }
  return devFallback;
}

function resolveJwtSecret(value: string | undefined): string {
  const trimmed = value?.trim() ?? '';
  if (isProduction && !isWorkerProcess) {
    const isWeak =
      trimmed.length < 32 || WEAK_SECRET_PATTERNS.some((pattern) => pattern.test(trimmed));
    if (isWeak) {
      console.error(
        'Startup aborted: JWT_SECRET must be set to a strong non-placeholder secret (at least 32 characters) in production.',
      );
      process.exit(1);
    }
    return trimmed;
  }

  if (trimmed.length >= 16) {
    return trimmed;
  }
  // Ephemeral random secret for local development/tests when JWT_SECRET is omitted
  return crypto.randomBytes(32).toString('hex');
}

if (isProduction && raw.PUBLISH_PROVIDER === 'meta' && !raw.META_PAGE_ACCESS_TOKEN.trim()) {
  console.error('Startup aborted: META_PAGE_ACCESS_TOKEN is required when PUBLISH_PROVIDER=meta.');
  process.exit(1);
}

export const env = {
  ...raw,
  DATABASE_URL: resolveRequiredUrl(
    raw.DATABASE_URL,
    'DATABASE_URL',
    'postgresql://postgres:postgres@localhost:5432/postpilot',
  ),
  REDIS_URL: resolveRequiredUrl(raw.REDIS_URL, 'REDIS_URL', 'redis://localhost:6379'),
  JWT_SECRET: resolveJwtSecret(raw.JWT_SECRET),
};
