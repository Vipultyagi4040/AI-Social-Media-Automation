import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, CheckCircle2, Copy, RotateCcw, XCircle } from 'lucide-react';
import { api, ApiClientError } from '../lib/api.ts';
import { useToast } from '../components/ToastProvider.tsx';
import { JobStatusBadge, PlatformBadge } from '../components/StatusBadge.tsx';

export function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['job', id],
    queryFn: () => api.getJob(id!),
    enabled: Boolean(id),
    refetchInterval: 3000,
  });

  const retryMutation = useMutation({
    mutationFn: () => api.retryJob(id!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['job', id] });
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      notify({ variant: 'success', title: 'Job queued for manual retry' });
    },
    onError: (err) => {
      notify({
        variant: 'error',
        title: 'Retry failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to retry job',
      });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () => api.cancelJob(id!),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['job', id] });
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      notify({ variant: 'info', title: 'Job cancelled' });
    },
    onError: (err) => {
      notify({
        variant: 'error',
        title: 'Cancel failed',
        description: err instanceof ApiClientError ? err.message : 'Unable to cancel job',
      });
    },
  });

  if (isLoading) {
    return <div className="h-64 animate-pulse rounded-lg bg-white dark:bg-slate-900" />;
  }

  if (error || !data?.job) {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40">
        Job not found.{' '}
        <Link to="/jobs" className="underline">
          Back to Jobs
        </Link>
      </div>
    );
  }

  const job = data.job;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/jobs"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Jobs
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight">
              {job.post?.topic ?? 'Publish Job'}
            </h1>
            <PlatformBadge platform={job.platform} />
            <JobStatusBadge status={job.status} />
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Job ID: <span className="font-mono">{job.id}</span> ·{' '}
            <Link to={`/posts/${job.postId}`} className="text-indigo-600 hover:underline dark:text-indigo-400">
              View Parent Post
            </Link>
          </p>
        </div>

        <div className="flex gap-2">
          {job.status === 'FAILED' && (
            <button
              type="button"
              disabled={retryMutation.isPending}
              onClick={() => retryMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Retry Job
            </button>
          )}
          {(job.status === 'QUEUED' || job.status === 'SCHEDULED') && (
            <button
              type="button"
              disabled={cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white px-3.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-400"
            >
              <XCircle className="h-3.5 w-3.5" /> Cancel Job
            </button>
          )}
        </div>
      </div>

      {/* Metadata Grid */}
      <div className="grid grid-cols-1 gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <span className="text-xs text-slate-500">Provider</span>
          <p className="mt-1 text-sm font-medium uppercase">{job.provider}</p>
        </div>
        <div>
          <span className="text-xs text-slate-500">Attempts</span>
          <p className="mt-1 text-sm font-medium">
            {job.attempts} / {job.maxAttempts}
          </p>
        </div>
        <div>
          <span className="text-xs text-slate-500">Provider Post ID</span>
          <p className="mt-1 truncate font-mono text-xs">{job.providerPostId ?? '—'}</p>
        </div>
        <div>
          <span className="text-xs text-slate-500">
            {job.publishedAt ? 'Published At' : job.scheduledFor ? 'Scheduled For' : 'Created At'}
          </span>
          <p className="mt-1 text-xs font-medium">
            {new Date(job.publishedAt ?? job.scheduledFor ?? job.createdAt).toLocaleString()}
          </p>
        </div>

        <div className="sm:col-span-2 lg:col-span-4">
          <span className="text-xs text-slate-500">Idempotency Key (SHA-256)</span>
          <div className="mt-1 flex items-center gap-2">
            <code className="truncate rounded bg-slate-100 px-2 py-1 font-mono text-xs dark:bg-slate-950">
              {job.idempotencyKey}
            </code>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(job.idempotencyKey);
                notify({ variant: 'info', title: 'Idempotency key copied' });
              }}
              className="rounded border border-slate-300 p-1 text-slate-500 hover:bg-slate-50 dark:border-slate-700"
              title="Copy idempotency key"
            >
              <Copy className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {job.lastError && (
          <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 sm:col-span-2 lg:col-span-4 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            <strong>Last Error:</strong> {job.lastError}
          </div>
        )}
      </div>

      {/* Attempts Timeline */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold">
          Attempts Timeline ({job.jobAttempts?.length ?? 0})
        </h2>

        {!job.jobAttempts?.length ? (
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Waiting for worker execution...
          </p>
        ) : (
          <div className="mt-4 space-y-3">
            {job.jobAttempts.map((attempt) => (
              <div
                key={attempt.id}
                className="rounded-md border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {attempt.outcome === 'SUCCESS' ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-600" />
                    )}
                    <span className="font-semibold">Attempt #{attempt.attemptNo}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        attempt.outcome === 'SUCCESS'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                      }`}
                    >
                      {attempt.outcome}
                    </span>
                  </div>
                  <span className="text-slate-400">
                    {new Date(attempt.startedAt).toLocaleString()}
                    {attempt.finishedAt
                      ? ` → ${new Date(attempt.finishedAt).toLocaleTimeString()}`
                      : ''}
                  </span>
                </div>

                {attempt.errorMessage && (
                  <p className="mt-2 text-rose-700 dark:text-rose-400">{attempt.errorMessage}</p>
                )}

                {attempt.providerResponse && (
                  <pre className="mt-2 overflow-x-auto rounded border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                    {JSON.stringify(attempt.providerResponse, null, 2)}
                  </pre>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
