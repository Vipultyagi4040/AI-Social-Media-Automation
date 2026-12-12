import type { JobStatus, PostStatus } from './enums.js';

const POST_TRANSITIONS: Record<PostStatus, ReadonlyArray<PostStatus>> = {
  DRAFT: ['DRAFT', 'PENDING_APPROVAL'],
  PENDING_APPROVAL: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'],
  APPROVED: ['PENDING_APPROVAL', 'APPROVED', 'DRAFT'],
  REJECTED: ['DRAFT', 'PENDING_APPROVAL'],
};

const JOB_TRANSITIONS: Record<JobStatus, ReadonlyArray<JobStatus>> = {
  SCHEDULED: ['QUEUED', 'PROCESSING', 'CANCELLED'],
  QUEUED: ['PROCESSING', 'CANCELLED', 'FAILED'],
  PROCESSING: ['PUBLISHED', 'QUEUED', 'FAILED'],
  PUBLISHED: [],
  FAILED: ['QUEUED'],
  CANCELLED: [],
};

export function canTransitionPost(from: PostStatus, to: PostStatus): boolean {
  return POST_TRANSITIONS[from].includes(to);
}

export function canPublishPost(status: PostStatus): boolean {
  return status === 'APPROVED';
}

export function canTransitionJob(from: JobStatus, to: JobStatus): boolean {
  return JOB_TRANSITIONS[from].includes(to);
}

export function isJobTerminal(status: JobStatus): boolean {
  return status === 'PUBLISHED' || status === 'CANCELLED';
}
