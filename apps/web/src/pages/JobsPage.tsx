import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { JOB_STATUSES, PLATFORMS } from '@postpilot/shared';
import { RefreshCw, RotateCcw, XCircle } from 'lucide-react';
import { api, ApiClientError } from '../lib/api.ts';
import { useJobStream } from '../hooks/useJobStream.ts';
import { useToast } from '../components/ToastProvider.tsx';
import { JobStatusBadge, PlatformBadge } from '../components/StatusBadge.tsx';

export function JobsPage() {
  const { notify } = useToast();
  const queryClient = useQueryClient();
  const { connected: sseConnected } = useJobStream(true);
  const [searchParams, setSearchParams] = useSearchParams();
  const [status, setStatus] = useState(() => searchParams.get('status') ?? '');
  const [platform, setPlatform] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setStatus(searchParams.get('status') ?? '');
    setPage(1);
  }, [searchParams]);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['jobs', { status, platform, page }],
    queryFn: () =>
      api.listJobs({
        status: status || undefined,
        platform: platform || undefined,
        page,
        limit: 15,
      }),
    refetchInterval: 5000,
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => api.retryJob(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['jobs'] });
      notify({ variant: 'success', title: 'Job re-queued for execution' });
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
    mutationFn: (id: string) => api.cancelJob(id),
    onSuccess: () => {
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Publish Jobs</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Background BullMQ queue deliveries, exponential retries, and idempotency keys{' '}
            <span className="ml-1 inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  sseConnected ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
              {sseConnected ? 'SSE Live' : 'Polling 5s'}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refetch()}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <select
          value={status}
          onChange={(e) => {
            const next = e.target.value;
            setStatus(next);
            if (next) {
              setSearchParams({ status: next });
            } else {
              setSearchParams({});
            }
            setPage(1);
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">All Job Statuses</option>
          {JOB_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={platform}
          onChange={(e) => {
            setPlatform(e.target.value);
            setPage(1);
          }}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
        >
          <option value="">All Platforms</option>
          {PLATFORMS.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {isLoading ? (
          <div className="space-y-2 p-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            ))}
          </div>
        ) : !data?.jobs.length ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            No publish jobs found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Post Topic</th>
                  <th className="px-4 py-3">Platform</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Attempts</th>
                  <th className="px-4 py-3">Scheduled / Published</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {data.jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="px-4 py-3">
                      <Link
                        to={`/jobs/${job.id}`}
                        className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100"
                      >
                        {job.post?.topic ?? job.postId}
                      </Link>
                      <p className="font-mono text-[11px] text-slate-400">
                        Key: {job.idempotencyKey.slice(0, 14)}...
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <PlatformBadge platform={job.platform} />
                    </td>
                    <td className="px-4 py-3">
                      <JobStatusBadge status={job.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                      {job.attempts} / {job.maxAttempts}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                      {job.publishedAt
                        ? `Published ${new Date(job.publishedAt).toLocaleString()}`
                        : job.scheduledFor
                          ? `Scheduled ${new Date(job.scheduledFor).toLocaleString()}`
                          : new Date(job.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {job.status === 'FAILED' && (
                          <button
                            type="button"
                            onClick={() => retryMutation.mutate(job.id)}
                            className="inline-flex items-center gap-1 rounded border border-indigo-300 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50 dark:border-indigo-800 dark:text-indigo-300"
                          >
                            <RotateCcw className="h-3 w-3" /> Retry
                          </button>
                        )}
                        {(job.status === 'QUEUED' || job.status === 'SCHEDULED') && (
                          <button
                            type="button"
                            onClick={() => cancelMutation.mutate(job.id)}
                            className="inline-flex items-center gap-1 rounded border border-rose-300 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                          >
                            <XCircle className="h-3 w-3" /> Cancel
                          </button>
                        )}
                        <Link
                          to={`/jobs/${job.id}`}
                          className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                        >
                          Inspect
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
