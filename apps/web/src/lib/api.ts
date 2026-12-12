import type {
  ApiErrorBody,
  ApprovalEventDTO,
  BusinessDTO,
  CaptionVariantDTO,
  DashboardStatsDTO,
  Platform,
  PostDTO,
  PublishJobDTO,
  UserDTO,
  ValidationResult,
} from '@postpilot/shared';

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown[];

  constructor(status: number, code: string, message: string, details?: unknown[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}${path}`;
  const res = await fetch(url, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : {};

  if (!res.ok) {
    const errBody = data as Partial<ApiErrorBody>;
    throw new ApiClientError(
      res.status,
      errBody.error?.code ?? 'API_ERROR',
      errBody.error?.message ?? `Request failed with status ${res.status}`,
      errBody.error?.details,
    );
  }

  return data as T;
}

export const api = {
  login(body: { email: string; password: string }) {
    return request<{ user: UserDTO }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  register(body: { email: string; password: string; name?: string }) {
    return request<{ user: UserDTO }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  logout() {
    return request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
  },
  me() {
    return request<{ user: UserDTO }>('/api/auth/me');
  },

  listBusinesses() {
    return request<{ businesses: BusinessDTO[] }>('/api/businesses');
  },
  createBusiness(body: {
    name: string;
    industry: string;
    description: string;
    defaultTone: string;
  }) {
    return request<{ business: BusinessDTO }>('/api/businesses', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  updateBusiness(
    id: string,
    body: Partial<{ name: string; industry: string; description: string; defaultTone: string }>,
  ) {
    return request<{ business: BusinessDTO }>(`/api/businesses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },

  getDashboardStats() {
    return request<DashboardStatsDTO>('/api/dashboard/stats');
  },

  listPosts(params: {
    status?: string;
    platform?: string;
    search?: string;
    from?: string;
    to?: string;
    page?: number;
    limit?: number;
  }) {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') sp.set(k, String(v));
    });
    const qs = sp.toString();
    return request<{
      posts: PostDTO[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/api/posts${qs ? `?${qs}` : ''}`);
  },
  getPost(id: string) {
    return request<{ post: PostDTO }>(`/api/posts/${id}`);
  },
  generatePost(body: {
    businessId?: string;
    businessName: string;
    industry: string;
    description: string;
    topic: string;
    targetAudience: string;
    tone: string;
    platforms: Platform[];
  }) {
    return request<{ post: PostDTO }>('/api/posts/generate', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  regeneratePost(
    id: string,
    body: {
      scope: 'all' | 'caption' | 'hashtags' | 'cta';
      platform: Platform;
      instruction?: string;
    },
  ) {
    return request<{ post: PostDTO }>(`/api/posts/${id}/regenerate`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  generateVariants(id: string, body: { platform: Platform; count?: number }) {
    return request<{ variants: CaptionVariantDTO[]; model: string }>(`/api/posts/${id}/variants`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  getAuditCsvUrl(id: string) {
    return `${API_BASE}/api/posts/${id}/history/export`;
  },
  getJobsStreamUrl() {
    return `${API_BASE}/api/jobs/stream`;
  },
  editPost(
    id: string,
    body: { platform: Platform; caption: string; hashtags: string[]; cta: string },
  ) {
    return request<{ post: PostDTO }>(`/api/posts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    });
  },
  validatePost(id: string) {
    return request<{ validationResults: Record<string, ValidationResult>; post: PostDTO }>(
      `/api/posts/${id}/validate`,
      { method: 'POST' },
    );
  },
  submitPost(id: string) {
    return request<{ post: PostDTO }>(`/api/posts/${id}/submit`, { method: 'POST' });
  },
  approvePost(id: string, body: { overrideReason?: string } = {}) {
    return request<{ post: PostDTO }>(`/api/posts/${id}/approve`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  rejectPost(id: string, body: { reason: string }) {
    return request<{ post: PostDTO }>(`/api/posts/${id}/reject`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },
  getPostHistory(id: string) {
    return request<{ history: ApprovalEventDTO[] }>(`/api/posts/${id}/history`);
  },
  publishPost(
    id: string,
    body: { platforms: Platform[]; mode: 'now' | 'schedule'; scheduledFor?: string },
    idempotencyKey: string,
  ) {
    return request<{ deduplicated: boolean; jobs: PublishJobDTO[] }>(`/api/posts/${id}/publish`, {
      method: 'POST',
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(body),
    });
  },

  listJobs(params: { status?: string; platform?: string; postId?: string; page?: number; limit?: number }) {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') sp.set(k, String(v));
    });
    const qs = sp.toString();
    return request<{
      jobs: PublishJobDTO[];
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/api/jobs${qs ? `?${qs}` : ''}`);
  },
  getJob(id: string) {
    return request<{ job: PublishJobDTO }>(`/api/jobs/${id}`);
  },
  retryJob(id: string) {
    return request<{ job: PublishJobDTO }>(`/api/jobs/${id}/retry`, { method: 'POST' });
  },
  cancelJob(id: string) {
    return request<{ job: PublishJobDTO }>(`/api/jobs/${id}/cancel`, { method: 'POST' });
  },

  getMockSettings() {
    return request<{
      provider: string;
      llmProvider: string;
      forceFail: boolean;
      failureRate: number;
    }>('/api/settings/mock');
  },
  updateMockSettings(body: { forceFail?: boolean; failureRate?: number }) {
    return request<{ provider: string; forceFail: boolean; failureRate: number }>(
      '/api/settings/mock',
      {
        method: 'PATCH',
        body: JSON.stringify(body),
      },
    );
  },
};
