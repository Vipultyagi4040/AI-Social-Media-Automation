import { z } from 'zod';
import {
  CLAIM_LAYERS,
  CLAIM_SEVERITIES,
  JOB_STATUSES,
  PLATFORMS,
  POST_STATUSES,
} from './enums.js';

export const platformSchema = z.enum(PLATFORMS);
export const postStatusSchema = z.enum(POST_STATUSES);
export const jobStatusSchema = z.enum(JOB_STATUSES);

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const registerSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  name: z.string().trim().min(2).max(80).optional(),
});

export const createBusinessSchema = z.object({
  name: z.string().trim().min(2, 'Business name is required').max(120),
  industry: z.string().trim().min(2, 'Industry is required').max(100),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(2000),
  defaultTone: z.string().trim().min(2).max(50).default('professional'),
});

export const updateBusinessSchema = createBusinessSchema.partial();

export const generatePostSchema = z.object({
  businessId: z.string().uuid().optional(),
  businessName: z.string().trim().min(2, 'Business name is required').max(120),
  industry: z.string().trim().min(2, 'Industry is required').max(100),
  description: z.string().trim().min(10, 'Business description is required').max(2000),
  topic: z.string().trim().min(3, 'Topic is required').max(300),
  targetAudience: z.string().trim().min(3, 'Target audience is required').max(300),
  tone: z.string().trim().min(2, 'Tone is required').max(60),
  platforms: z.array(platformSchema).min(1, 'Select at least one platform'),
});

export const platformContentSchema = z.object({
  caption: z.string().trim().min(5, 'Caption cannot be empty').max(5000),
  hashtags: z
    .array(
      z
        .string()
        .trim()
        .min(2)
        .max(50)
        .transform((tag) => (tag.startsWith('#') ? tag : `#${tag}`)),
    )
    .min(5, 'Provide at least 5 hashtags')
    .max(15, 'Maximum 15 hashtags allowed'),
  cta: z.string().trim().min(3, 'CTA cannot be empty').max(300),
});

export const llmMultiPlatformResponseSchema = z.object({
  FACEBOOK: platformContentSchema.optional(),
  INSTAGRAM: platformContentSchema.optional(),
});

export const regeneratePostSchema = z.object({
  scope: z.enum(['all', 'caption', 'hashtags', 'cta']),
  platform: platformSchema,
  instruction: z.string().trim().max(400).optional(),
});

export const generateVariantsSchema = z.object({
  platform: platformSchema,
  count: z.coerce.number().int().min(2).max(3).default(3),
});

export const llmVariantsResponseSchema = z.object({
  variants: z
    .array(
      z.object({
        angle: z.string().trim().min(2).max(60),
        caption: z.string().trim().min(5).max(5000),
        cta: z.string().trim().min(3).max(300),
      }),
    )
    .min(2)
    .max(3),
});

export const editPostSchema = z.object({
  platform: platformSchema,
  caption: z.string().trim().min(1, 'Caption is required').max(5000),
  hashtags: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(60)
        .transform((tag) => (tag.startsWith('#') ? tag : `#${tag}`)),
    )
    .min(1, 'At least one hashtag is required')
    .max(20, 'Maximum 20 hashtags allowed'),
  cta: z.string().trim().min(1, 'CTA is required').max(300),
});

export const approvePostSchema = z.object({
  overrideReason: z.string().trim().min(5).max(500).optional(),
});

export const rejectPostSchema = z.object({
  reason: z.string().trim().min(3, 'Rejection reason is required').max(500),
});

export const publishPostSchema = z
  .object({
    platforms: z.array(platformSchema).min(1, 'Select at least one platform'),
    mode: z.enum(['now', 'schedule']),
    scheduledFor: z.string().datetime({ offset: true }).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.mode === 'schedule') {
      if (!data.scheduledFor) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'scheduledFor is required when mode is schedule',
          path: ['scheduledFor'],
        });
      } else if (new Date(data.scheduledFor).getTime() <= Date.now()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'scheduledFor must be in the future',
          path: ['scheduledFor'],
        });
      }
    }
  });

export const claimFlagSchema = z.object({
  claim: z.string(),
  reason: z.string(),
  severity: z.enum(CLAIM_SEVERITIES),
  layer: z.enum(CLAIM_LAYERS),
  category: z.string().optional(),
});

export const llmClaimListSchema = z.object({
  claims: z.array(
    z.object({
      claim: z.string().min(1),
      reason: z.string().min(1),
      severity: z.enum(CLAIM_SEVERITIES),
    }),
  ),
});

export const validationResultSchema = z.object({
  passed: z.boolean(),
  blocked: z.boolean(),
  summary: z.string(),
  flags: z.array(claimFlagSchema),
  checkedAt: z.string(),
});

export const listPostsQuerySchema = z.object({
  status: postStatusSchema.optional(),
  platform: platformSchema.optional(),
  search: z.string().trim().max(120).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listJobsQuerySchema = z.object({
  status: jobStatusSchema.optional(),
  platform: platformSchema.optional(),
  postId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const mockSettingsSchema = z.object({
  forceFail: z.boolean().optional(),
  failureRate: z.number().min(0).max(1).optional(),
});
