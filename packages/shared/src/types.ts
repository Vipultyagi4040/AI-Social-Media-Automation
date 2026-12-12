import type {
  ApprovalAction,
  AttemptOutcome,
  ClaimLayer,
  ClaimSeverity,
  JobStatus,
  Platform,
  PostStatus,
  VersionSource,
} from './enums.js';

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown[];
    requestId?: string;
  };
}

export interface ClaimFlag {
  claim: string;
  reason: string;
  severity: ClaimSeverity;
  layer: ClaimLayer;
  category?: string;
}

export interface ValidationResult {
  passed: boolean;
  blocked: boolean;
  summary: string;
  flags: ClaimFlag[];
  checkedAt: string;
}

export interface CaptionVariantDTO {
  angle: string;
  caption: string;
  cta: string;
  validationResult: ValidationResult;
}

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface BusinessDTO {
  id: string;
  userId: string;
  name: string;
  industry: string;
  description: string;
  defaultTone: string;
  createdAt: string;
}

export interface PostVersionDTO {
  id: string;
  postId: string;
  versionNo: number;
  platform: Platform;
  caption: string;
  hashtags: string[];
  cta: string;
  source: VersionSource;
  prompt: string | null;
  model: string | null;
  validationResult: ValidationResult;
  createdAt: string;
}

export interface ApprovalEventDTO {
  id: string;
  postId: string;
  versionId: string;
  actorId: string;
  actorName?: string;
  action: ApprovalAction;
  comment: string | null;
  createdAt: string;
}

export interface JobAttemptDTO {
  id: string;
  jobId: string;
  attemptNo: number;
  startedAt: string;
  finishedAt: string | null;
  outcome: AttemptOutcome;
  errorMessage: string | null;
  providerResponse: Record<string, unknown> | null;
}

export interface PublishJobDTO {
  id: string;
  postId: string;
  versionId: string;
  platform: Platform;
  status: JobStatus;
  scheduledFor: string | null;
  idempotencyKey: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  bullmqJobId: string | null;
  provider: string;
  providerPostId: string | null;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  jobAttempts?: JobAttemptDTO[];
  post?: {
    id: string;
    topic: string;
    status: PostStatus;
    business?: {
      id: string;
      name: string;
    };
  };
}

export interface PostDTO {
  id: string;
  businessId: string;
  topic: string;
  targetAudience: string;
  tone: string;
  status: PostStatus;
  currentVersionId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  business?: BusinessDTO;
  versions?: PostVersionDTO[];
  approvalEvents?: ApprovalEventDTO[];
  publishJobs?: PublishJobDTO[];
}

export interface DashboardStatsDTO {
  kpis: {
    totalPosts: number;
    scheduledPosts: number;
    publishedPosts: number;
    failedJobs: number;
    pendingApproval: number;
  };
  postsPerDay: Array<{
    date: string;
    published: number;
    failed: number;
  }>;
  successVsFailure: {
    published: number;
    failed: number;
    queuedOrScheduled: number;
  };
  recentActivity: Array<{
    id: string;
    type: 'APPROVAL' | 'JOB';
    title: string;
    subtitle: string;
    status: string;
    timestamp: string;
    postId: string;
  }>;
}
