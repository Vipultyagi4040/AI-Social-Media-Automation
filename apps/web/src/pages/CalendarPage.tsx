import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import type { PublishJobDTO } from '@postpilot/shared';
import { api } from '../lib/api.ts';
import { JobStatusBadge, PlatformBadge } from '../components/StatusBadge.tsx';

function toLocalDateKey(dateInput: Date | string): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const JOB_PILL_COLORS: Record<string, string> = {
  SCHEDULED: 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-200',
  QUEUED:
    'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200',
  PROCESSING:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
  PUBLISHED:
    'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200',
  FAILED:
    'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200',
  CANCELLED:
    'border-slate-200 bg-slate-100 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
};

export function CalendarPage() {
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const { data, isLoading } = useQuery({
    queryKey: ['calendar-jobs'],
    queryFn: () => api.listJobs({ limit: 100 }),
    refetchInterval: 5000,
  });

  const jobsByDate = useMemo(() => {
    const map = new Map<string, PublishJobDTO[]>();
    for (const job of data?.jobs ?? []) {
      const targetIso = job.scheduledFor ?? job.publishedAt ?? job.createdAt;
      const key = toLocalDateKey(targetIso);
      const list = map.get(key) ?? [];
      list.push(job);
      map.set(key, list);
    }
    return map;
  }, [data]);

  const calendarDays = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstDayOfMonth = new Date(year, month, 1);
    const startWeekday = (firstDayOfMonth.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = Math.ceil((startWeekday + daysInMonth) / 7) * 7;

    return Array.from({ length: totalCells }, (_, idx) => {
      const date = new Date(year, month, 1 - startWeekday + idx);
      return {
        date,
        key: toLocalDateKey(date),
        inCurrentMonth: date.getMonth() === month,
      };
    });
  }, [cursor]);

  const todayKey = toLocalDateKey(new Date());
  const monthLabel = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const upcomingScheduled = (data?.jobs ?? []).filter((j) => j.status === 'SCHEDULED');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <CalendarDays className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            Content Calendar
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Visual schedule of upcoming, published, and failed social media deliveries.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-md border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() =>
                setCursor((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
              }
              className="p-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
              }}
              className="border-x border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              {monthLabel}
            </button>
            <button
              type="button"
              onClick={() =>
                setCursor((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
              }
              className="p-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <Link
            to="/create"
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            New Post
          </Link>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50 text-center text-xs font-medium text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
            <div key={d} className="py-2">
              {d}
            </div>
          ))}
        </div>

        {isLoading ? (
          <div className="h-96 animate-pulse bg-slate-100/60 dark:bg-slate-800/40" />
        ) : (
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200 dark:divide-slate-800">
            {calendarDays.map((cell) => {
              const dayJobs = jobsByDate.get(cell.key) ?? [];
              const isToday = cell.key === todayKey;
              return (
                <div
                  key={cell.key}
                  className={`min-h-[112px] p-2 ${
                    cell.inCurrentMonth
                      ? 'bg-white dark:bg-slate-900'
                      : 'bg-slate-50/70 text-slate-400 dark:bg-slate-950/50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                        isToday
                          ? 'bg-indigo-600 text-white'
                          : cell.inCurrentMonth
                            ? 'text-slate-700 dark:text-slate-300'
                            : 'text-slate-400 dark:text-slate-600'
                      }`}
                    >
                      {cell.date.getDate()}
                    </span>
                    {dayJobs.length > 0 && (
                      <span className="text-[10px] text-slate-400">{dayJobs.length}</span>
                    )}
                  </div>

                  <div className="mt-1.5 space-y-1">
                    {dayJobs.slice(0, 3).map((job) => (
                      <Link
                        key={job.id}
                        to={`/jobs/${job.id}`}
                        className={`block truncate rounded border px-1.5 py-0.5 text-[11px] font-medium hover:opacity-85 ${
                          JOB_PILL_COLORS[job.status] ?? JOB_PILL_COLORS.QUEUED
                        }`}
                        title={`${job.platform}: ${job.post?.topic ?? job.postId} (${job.status})`}
                      >
                        <span className="mr-1 font-mono text-[10px]">
                          {job.platform === 'INSTAGRAM' ? 'IG' : 'FB'}
                        </span>
                        {job.post?.topic ?? 'Scheduled post'}
                      </Link>
                    ))}
                    {dayJobs.length > 3 && (
                      <p className="px-1 text-[10px] text-slate-400">
                        +{dayJobs.length - 3} more
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Upcoming Scheduled Queue */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold">
          Upcoming Scheduled Posts ({upcomingScheduled.length})
        </h2>
        {upcomingScheduled.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            No future posts scheduled yet. Approve a post and choose Schedule to see it here.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-200 text-xs dark:divide-slate-800">
            {upcomingScheduled.map((job) => (
              <li key={job.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div className="flex items-center gap-2">
                  <PlatformBadge platform={job.platform} />
                  <Link
                    to={`/jobs/${job.id}`}
                    className="font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100"
                  >
                    {job.post?.topic ?? job.postId}
                  </Link>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-slate-500">
                    {job.scheduledFor ? new Date(job.scheduledFor).toLocaleString() : '—'}
                  </span>
                  <JobStatusBadge status={job.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
