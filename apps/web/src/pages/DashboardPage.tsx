import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  FileText,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { api } from '../lib/api.ts';
import { useJobStream } from '../hooks/useJobStream.ts';
import { JobStatusBadge, PostStatusBadge } from '../components/StatusBadge.tsx';
import type { JobStatus, PostStatus } from '@postpilot/shared';

function renderActivityBadge(status: string) {
  if (
    status === 'QUEUED' ||
    status === 'SCHEDULED' ||
    status === 'PROCESSING' ||
    status === 'PUBLISHED' ||
    status === 'FAILED' ||
    status === 'CANCELLED'
  ) {
    return <JobStatusBadge status={status as JobStatus} />;
  }
  if (
    status === 'DRAFT' ||
    status === 'PENDING_APPROVAL' ||
    status === 'APPROVED' ||
    status === 'REJECTED'
  ) {
    return <PostStatusBadge status={status as PostStatus} />;
  }
  return (
    <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
      {status}
    </span>
  );
}

export function DashboardPage() {
  const { connected: sseConnected } = useJobStream(true);
  const { data: stats, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: () => api.getDashboardStats(),
    refetchInterval: 5000,
  });

  const { data: recentJobs } = useQuery({
    queryKey: ['dashboard-recent-jobs'],
    queryFn: () => api.listJobs({ limit: 5 }),
    refetchInterval: 5000,
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
        <div className="h-64 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </div>
    );
  }

  if (error || !stats) {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
        <p className="font-medium">Failed to load dashboard metrics.</p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 rounded-md bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-700"
        >
          Retry
        </button>
      </div>
    );
  }

  const maxDayValue = Math.max(
    1,
    ...stats.postsPerDay.map((d) => d.published + d.failed),
  );
  const totalOutcomes =
    stats.successVsFailure.published + stats.successVsFailure.failed;
  const successRate =
    totalOutcomes > 0
      ? Math.round((stats.successVsFailure.published / totalOutcomes) * 100)
      : 100;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Live overview of content approvals and publishing queue{' '}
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
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refetch()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <Link
            to="/create"
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            New Post
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Posts</span>
            <FileText className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {stats.kpis.totalPosts}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {stats.kpis.pendingApproval} pending approval
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Scheduled Posts</span>
            <CalendarClock className="h-4 w-4 text-sky-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {stats.kpis.scheduledPosts}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Queued for future release
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Published Posts</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {stats.kpis.publishedPosts}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Delivered across platforms
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Failed Jobs</span>
            <AlertCircle className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900 dark:text-slate-100">
            {stats.kpis.failedJobs}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Eligible for manual retry
          </p>
        </div>
      </div>

      {/* Charts & Status Overview */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Publishing Throughput (Last 7 Days)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily published vs failed delivery jobs
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Published
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" /> Failed
              </span>
            </div>
          </div>

          <div className="mt-6 flex h-44 items-end gap-3 border-b border-slate-200 pb-2 dark:border-slate-800">
            {stats.postsPerDay.map((day) => {
              const pubH = Math.round((day.published / maxDayValue) * 140);
              const failH = Math.round((day.failed / maxDayValue) * 140);
              return (
                <div key={day.date} className="flex flex-1 flex-col items-center gap-2">
                  <div className="flex w-full max-w-[44px] flex-col justify-end gap-0.5" style={{ height: 140 }}>
                    {day.failed > 0 && (
                      <div
                        title={`${day.failed} failed`}
                        className="w-full rounded-t bg-rose-500"
                        style={{ height: Math.max(4, failH) }}
                      />
                    )}
                    {day.published > 0 && (
                      <div
                        title={`${day.published} published`}
                        className="w-full rounded-t bg-emerald-500"
                        style={{ height: Math.max(4, pubH) }}
                      />
                    )}
                    {day.published === 0 && day.failed === 0 && (
                      <div className="h-1 w-full rounded bg-slate-100 dark:bg-slate-800" />
                    )}
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {day.date.slice(5)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Success vs Failure Ratio
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Completed worker deliveries
          </p>

          <div className="mt-6">
            <div className="flex items-baseline justify-between">
              <span className="text-3xl font-semibold text-slate-900 dark:text-slate-100">
                {successRate}%
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {stats.successVsFailure.published} / {totalOutcomes} succeeded
              </span>
            </div>
            <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="bg-emerald-500 transition-all"
                style={{
                  width: `${totalOutcomes > 0 ? (stats.successVsFailure.published / totalOutcomes) * 100 : 100}%`,
                }}
              />
              <div
                className="bg-rose-500 transition-all"
                style={{
                  width: `${totalOutcomes > 0 ? (stats.successVsFailure.failed / totalOutcomes) * 100 : 0}%`,
                }}
              />
            </div>

            <dl className="mt-6 space-y-2 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Published</dt>
                <dd className="font-medium text-emerald-700 dark:text-emerald-400">
                  {stats.successVsFailure.published}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">Failed</dt>
                <dd className="font-medium text-rose-700 dark:text-rose-400">
                  {stats.successVsFailure.failed}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500 dark:text-slate-400">In Queue / Scheduled</dt>
                <dd className="font-medium text-indigo-700 dark:text-indigo-400">
                  {stats.successVsFailure.queuedOrScheduled}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      {/* Live Jobs & Recent Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Recent Publish Jobs</h2>
            <Link to="/jobs" className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
              View all jobs
            </Link>
          </div>
          {!recentJobs?.jobs.length ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No publish jobs yet. Generate, approve, and publish a post to watch live worker transitions.
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {recentJobs.jobs.map((job) => (
                <li key={job.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <Link
                      to={`/jobs/${job.id}`}
                      className="block truncate text-sm font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100"
                    >
                      {job.post?.topic ?? job.postId}
                    </Link>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {job.platform} · Attempt {job.attempts}/{job.maxAttempts}
                    </p>
                  </div>
                  <JobStatusBadge status={job.status} />
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Recent Activity</h2>
            <Link to="/posts" className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
              View all posts
            </Link>
          </div>
          {stats.recentActivity.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No activity recorded yet. Create your first AI post to begin.
            </div>
          ) : (
            <ul className="divide-y divide-slate-200 dark:divide-slate-800">
              {stats.recentActivity.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <Link
                      to={`/posts/${item.postId}`}
                      className="block truncate text-sm font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100"
                    >
                      {item.title}
                    </Link>
                    <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                      {item.subtitle}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    {renderActivityBadge(item.status)}
                    <span className="text-[11px] text-slate-400">
                      {new Date(item.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
