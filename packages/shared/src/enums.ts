export const PLATFORMS = ['FACEBOOK', 'INSTAGRAM'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const POST_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

export const VERSION_SOURCES = ['AI', 'MANUAL'] as const;
export type VersionSource = (typeof VERSION_SOURCES)[number];

export const APPROVAL_ACTIONS = [
  'SUBMITTED',
  'APPROVED',
  'REJECTED',
  'EDITED',
  'OVERRIDE',
] as const;
export type ApprovalAction = (typeof APPROVAL_ACTIONS)[number];

export const JOB_STATUSES = [
  'SCHEDULED',
  'QUEUED',
  'PROCESSING',
  'PUBLISHED',
  'FAILED',
  'CANCELLED',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const ATTEMPT_OUTCOMES = ['SUCCESS', 'FAILURE'] as const;
export type AttemptOutcome = (typeof ATTEMPT_OUTCOMES)[number];

export const CLAIM_SEVERITIES = ['high', 'medium', 'low'] as const;
export type ClaimSeverity = (typeof CLAIM_SEVERITIES)[number];

export const CLAIM_LAYERS = ['rule', 'llm'] as const;
export type ClaimLayer = (typeof CLAIM_LAYERS)[number];

export const TONE_OPTIONS = [
  'professional',
  'friendly',
  'witty',
  'luxury',
  'urgent',
  'educational',
  'inspirational',
] as const;

export const INSTAGRAM_CAPTION_LIMIT = 2200;
export const FACEBOOK_CAPTION_LIMIT = 63206;
