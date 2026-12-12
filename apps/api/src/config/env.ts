import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

// Load root .env if present (monorepo friendly)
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

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://postgres:postgres@localhost:5432/postpilot'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  JWT_SECRET: z.string().min(8).default('dev-jwt-secret-change-me-in-production'),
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

export const env = parsed.data;
