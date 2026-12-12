import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { INSTAGRAM_CAPTION_LIMIT, type Platform } from '@postpilot/shared';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Download,
  Edit3,
  History,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';

function getNextLocalSlot(hour24: number): string {
  const now = new Date();
  const slot = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour24, 0, 0, 0);
  if (slot.getTime() <= now.getTime() + 10 * 60 * 1000) {
    slot.setDate(slot.getDate() + 1);
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${slot.getFullYear()}-${pad(slot.getMonth() + 1)}-${pad(slot.getDate())}T${pad(
    slot.getHours(),
  )}:${pad(slot.getMinutes())}`;
}
import { api, ApiClientError } from '../lib/api.ts';
import { useToast } from '../components/ToastProvider.tsx';
import { HighlightedText, ValidationPanel } from '../components/ClaimsHighlighter.tsx';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { JobStatusBadge, PlatformBadge, PostStatusBadge } from '../components/StatusBadge.tsx';

export function PostDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { notify } = useToast();
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['post', id],
    queryFn: () => api.getPost(id!),
    enabled: Boolean(id),
    refetchInterval: 5000,
  });

  const post = data?.post;
  const availablePlatforms = Array.from(new Set((post?.versions ?? []).map((v) => v.platform)));

  const [activePlatform, setActivePlatform] = useState<Platform>('FACEBOOK');
  const [editing, setEditing] = useState(false);
  const [caption, setCaption] = useState('');
  const [hashtagsText, setHashtagsText] = useState('');
  const [cta, setCta] = useState('');

  const [rejectOpen, setRejectOpen] = useState(false);
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [publishMode, setPublishMode] = useState<'now' | 'schedule'>('now');
  const [publishPlatforms, setPublishPlatforms] = useState<Platform[]>([]);
  const [scheduledLocal, setScheduledLocal] = useState('');

  useEffect(() => {
    if (!post) return;
    const platforms = Array.from(new Set((post.versions ?? []).map((v) => v.platform)));
    if (platforms.length > 0 && !platforms.includes(activePlatform)) {
      setActivePlatform(platforms[0]!);
    }
    if (publishPlatforms.length === 0 && platforms.length > 0) {
      setPublishPlatforms(platforms);
    }
  }, [post, activePlatform, publishPlatforms.length]);

  const currentVersion = (post?.versions ?? []).find((v) => v.platform === activePlatform);

  useEffect(() => {
    if (currentVersion && !editing) {
      setCaption(currentVersion.caption);
      setHashtagsText(currentVersion.hashtags.join(' '));
      setCta(currentVersion.cta);
    }
  }, [currentVersion, editing]);

  const refreshPost = () => {
    void queryClient.invalidateQueries({ queryKey: ['post', id] });
    void queryClient.invalidateQueries({ queryKey: ['posts'] });
    void queryClient.invalidateQueries({ queryKey: ['jobs'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
  };

  const editMutation = useMutation({
    mutationFn: () => {
      const parsedTags = hashtagsText
        .split(/[\s,]+/)
        .map((t) => t.trim())
        .filter(Boolean)
        .map((t) => (t.startsWith('#') ? t : `#${t}`));
      return api.editPost(id!, {
        platform: activePlatform,
        caption,
        hashtags: parsedTags,
        cta,
      });
    },
    onSuccess: () => {
      setEditing(false);
      refreshPost();
      notify({
        variant: 'success',
        title: 'Edit saved & claims re-validated',
        description:
          post?.status === 'APPROVED'
            ? 'Prior approval was reset to Pending Approval and queued jobs were cancelled.'
            : undefined,
      });
    },
    onError: (err) => {
      notify({
        variant: 'error',
        title: 'Failed to save edit',
        description: err instanceof ApiClientError ? err.message : 'Check your input fields',
      });
    },
  });

  const submitMutation = useMutation({
    mutationFn: () => api.submitPost(id!),
    onSuccess: () => {
      refreshPost();
      notify({ variant: 'success', title: 'Submitted for approval' });
    },
  });

  const approveMutation = useMutation({
    mutationFn: (overrideReason?: string) => api.approvePost(id!, { overrideReason }),
    onSuccess: () => {
      setOverrideOpen(false);
      refreshPost();
      notify({ variant: 'success', title: 'Post approved for publishing' });
    },
    onError: (err) => {
      if (err instanceof ApiClientError && err.code === 'CLAIMS_BLOCKED') {
        setOverrideOpen(true);
        notify({
          variant: 'warning',
          title: 'Approval blocked by high-severity claims',
          description: 'Edit the flagged text or provide a written override justification.',
        });
      } else {
        notify({
          variant: 'error',
          title: 'Approval failed',
          description: err instanceof ApiClientError ? err.message : 'Unable to approve',
        });
      }
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (reason: string) => api.rejectPost(id!, { reason }),
    onSuccess: () => {
      setRejectOpen(false);
      refreshPost();
      notify({ variant: 'info', title: 'Post rejected' });
    },
  });

  const revalidateMutation = useMutation({
    mutationFn: () => api.validatePost(id!),
    onSuccess: () => {
      refreshPost();
      notify({ variant: 'success', title: 'Claims validation updated' });
    },
  });

  const publishMutation = useMutation({
    mutationFn: () => {
      const scheduledIso =
        publishMode === 'schedule' && scheduledLocal
          ? new Date(scheduledLocal).toISOString()
          : undefined;
      const key = `${id}-${publishPlatforms.join('-')}-${publishMode}-${scheduledIso ?? 'now'}`;
      return api.publishPost(
        id!,
        {
          platforms: publishPlatforms,
          mode: publishMode,
          ...(scheduledIso ? { scheduledFor: scheduledIso } : {}),
        },
        key,
      );
    },
    onSuccess: (res) => {
      setPublishConfirmOpen(false);
      refreshPost();
      notify({
        variant: res.deduplicated ? 'info' : 'success',
        title: res.deduplicated
          ? 'Duplicate publish prevented (idempotent)'
          : publishMode === 'schedule'
            ? 'Publish job(s) scheduled'
            : 'Publish job(s) queued',
        description: `${res.jobs.length} platform job(s) active.`,
      });
    },
    onError: (err) => {
      setPublishConfirmOpen(false);
      notify({
        variant: 'error',
        title: 'Publishing blocked',
        description: err instanceof ApiClientError ? err.message : 'Failed to enqueue publish job',
      });
    },
  });

  if (isLoading) {
    return <div className="h-64 animate-pulse rounded-lg bg-white dark:bg-slate-900" />;
  }

  if (error || !post) {
    return (
      <div className="rounded-lg border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40">
        Post not found or failed to load.{' '}
        <Link to="/posts" className="underline">
          Back to Posts
        </Link>
      </div>
    );
  }

  const isAnyVersionBlocked = availablePlatforms.some((p) => {
    const latest = (post.versions ?? []).find((v) => v.platform === p);
    return latest?.validationResult?.blocked;
  });

  const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            to="/posts"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Posts
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight">{post.topic}</h1>
            <PostStatusBadge status={post.status} />
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {post.business?.name} · Audience: {post.targetAudience} · Tone: {post.tone}
          </p>
        </div>

        {/* Approval Action Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => revalidateMutation.mutate()}
            disabled={revalidateMutation.isPending}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${revalidateMutation.isPending ? 'animate-spin' : ''}`} />
            Re-check Claims
          </button>

          {(post.status === 'DRAFT' || post.status === 'REJECTED') && (
            <button
              type="button"
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
            >
              Submit for Approval
            </button>
          )}

          {(post.status === 'PENDING_APPROVAL' || post.status === 'DRAFT') && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (isAnyVersionBlocked) {
                    setOverrideOpen(true);
                  } else {
                    approveMutation.mutate(undefined);
                  }
                }}
                disabled={approveMutation.isPending}
                className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-700"
              >
                {isAnyVersionBlocked ? (
                  <ShieldAlert className="h-3.5 w-3.5" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                {isAnyVersionBlocked ? 'Override & Approve' : 'Approve'}
              </button>
              <button
                type="button"
                onClick={() => setRejectOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-400"
              >
                <XCircle className="h-3.5 w-3.5" />
                Reject
              </button>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Content + Editor + Version History */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
              <div className="flex gap-2">
                {availablePlatforms.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      setEditing(false);
                      setActivePlatform(p);
                    }}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                      activePlatform === p
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {p === 'FACEBOOK' ? 'Facebook' : 'Instagram'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Edit3 className="h-3.5 w-3.5" />
                {editing ? 'Cancel Edit' : 'Edit Content'}
              </button>
            </div>

            {currentVersion && (
              <div className="mt-4 space-y-4">
                <ValidationPanel validation={currentVersion.validationResult} />

                {editing ? (
                  <div className="space-y-3">
                    {post.status === 'APPROVED' && (
                      <div className="rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                        Editing an approved post will reset its status to Pending Approval and cancel
                        any queued/scheduled jobs.
                      </div>
                    )}
                    <div>
                      <div className="flex justify-between text-xs">
                        <label className="font-medium">Caption</label>
                        <span className="text-slate-500">
                          {caption.length}
                          {activePlatform === 'INSTAGRAM' ? ` / ${INSTAGRAM_CAPTION_LIMIT}` : ''}
                        </span>
                      </div>
                      <textarea
                        rows={5}
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium">CTA</label>
                      <input
                        value={cta}
                        onChange={(e) => setCta(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium">Hashtags (space separated)</label>
                      <input
                        value={hashtagsText}
                        onChange={(e) => setHashtagsText(e.target.value)}
                        className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={editMutation.isPending}
                      onClick={() => editMutation.mutate()}
                      className="rounded-md bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                    >
                      {editMutation.isPending ? 'Saving...' : 'Save New Version'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 text-sm">
                    <div className="rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950">
                      <p className="whitespace-pre-wrap leading-relaxed text-slate-800 dark:text-slate-200">
                        <HighlightedText
                          text={currentVersion.caption}
                          flags={currentVersion.validationResult.flags}
                        />
                      </p>
                      <p className="mt-3 font-medium text-indigo-700 dark:text-indigo-400">
                        <HighlightedText
                          text={currentVersion.cta}
                          flags={currentVersion.validationResult.flags}
                        />
                      </p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {currentVersion.hashtags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded bg-slate-200/80 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    </div>
                    <p className="text-xs text-slate-500">
                      Version {currentVersion.versionNo} · Source: {currentVersion.source}
                      {currentVersion.model ? ` · Model: ${currentVersion.model}` : ''}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Version History */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <History className="h-4 w-4 text-slate-400" />
              Version History ({post.versions?.length ?? 0})
            </h2>
            <ul className="mt-3 divide-y divide-slate-200 text-xs dark:divide-slate-800">
              {(post.versions ?? []).map((v) => (
                <li key={v.id} className="py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PlatformBadge platform={v.platform} />
                      <span className="font-semibold">v{v.versionNo}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase dark:bg-slate-800">
                        {v.source}
                      </span>
                    </div>
                    <span className="text-slate-400">
                      {new Date(v.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-slate-600 dark:text-slate-400">
                    {v.caption}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Right: Publish Controls + Per-Platform Jobs + Approval Timeline */}
        <div className="space-y-6 lg:col-span-5">
          {/* Publish / Schedule Card */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold">Publish & Schedule</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Only approved posts can be queued. Times shown in your timezone ({userTimezone}) and
              stored in UTC.
            </p>

            {post.status !== 'APPROVED' && (
              <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                Current status is <strong>{post.status}</strong>. Approve this post first to enable
                publishing.
              </div>
            )}

            <div className="mt-4 space-y-3">
              <div>
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Platforms to Publish
                </span>
                <div className="mt-1.5 flex gap-2">
                  {availablePlatforms.map((p) => (
                    <label
                      key={p}
                      className="flex cursor-pointer items-center gap-1.5 rounded border border-slate-200 px-2.5 py-1 text-xs dark:border-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={publishPlatforms.includes(p)}
                        onChange={() =>
                          setPublishPlatforms((prev) =>
                            prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p],
                          )
                        }
                      />
                      {p}
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPublishMode('now')}
                  className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-medium ${
                    publishMode === 'now'
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-400'
                  }`}
                >
                  <Send className="mr-1 inline h-3 w-3" /> Publish Now
                </button>
                <button
                  type="button"
                  onClick={() => setPublishMode('schedule')}
                  className={`flex-1 rounded-md border px-3 py-1.5 text-xs font-medium ${
                    publishMode === 'schedule'
                      ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-400'
                  }`}
                >
                  <CalendarClock className="mr-1 inline h-3 w-3" /> Schedule
                </button>
              </div>

              {publishMode === 'schedule' && (
                <div className="space-y-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Scheduled Date & Time ({userTimezone})
                    </label>
                    <input
                      type="datetime-local"
                      value={scheduledLocal}
                      onChange={(e) => setScheduledLocal(e.target.value)}
                      className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </div>
                  <div>
                    <p className="flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <Sparkles className="h-3 w-3 text-indigo-500" />
                      Best-time-to-post suggestions:
                    </p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      {[
                        { label: '11:00 AM (IG Peak)', hour: 11 },
                        { label: '1:00 PM (FB Peak)', hour: 13 },
                        { label: '7:00 PM (Evening)', hour: 19 },
                      ].map((slot) => (
                        <button
                          key={slot.hour}
                          type="button"
                          onClick={() => setScheduledLocal(getNextLocalSlot(slot.hour))}
                          className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                        >
                          {slot.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={
                  post.status !== 'APPROVED' ||
                  publishPlatforms.length === 0 ||
                  (publishMode === 'schedule' && !scheduledLocal) ||
                  publishMutation.isPending
                }
                onClick={() => setPublishConfirmOpen(true)}
                className="w-full rounded-md bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-40"
              >
                {publishMode === 'now' ? 'Queue Immediate Publish' : 'Schedule Publish Job'}
              </button>
            </div>
          </div>

          {/* Per-Platform Jobs */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold">
              Publish Jobs ({post.publishJobs?.length ?? 0})
            </h2>
            {!post.publishJobs?.length ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                No jobs queued for this post yet.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-200 text-xs dark:divide-slate-800">
                {post.publishJobs.map((job) => (
                  <li key={job.id} className="py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <PlatformBadge platform={job.platform} />
                        <span className="font-mono text-[11px] text-slate-500">
                          {job.attempts}/{job.maxAttempts} attempts
                        </span>
                      </div>
                      <JobStatusBadge status={job.status} />
                    </div>
                    {job.scheduledFor && (
                      <p className="mt-1 text-slate-500">
                        Scheduled: {new Date(job.scheduledFor).toLocaleString()}
                      </p>
                    )}
                    {job.lastError && (
                      <p className="mt-1 text-rose-600 dark:text-rose-400">{job.lastError}</p>
                    )}
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="font-mono text-[10px] text-slate-400">
                        Key: {job.idempotencyKey.slice(0, 12)}...
                      </span>
                      <Link
                        to={`/jobs/${job.id}`}
                        className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
                      >
                        Job Details
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Approval Timeline */}
          <div className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Approval Timeline</h2>
              <a
                href={api.getAuditCsvUrl(post.id)}
                download={`post-${post.id}-audit.csv`}
                className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Download className="h-3 w-3" /> Export CSV
              </a>
            </div>
            {!post.approvalEvents?.length ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                No approval events yet.
              </p>
            ) : (
              <ul className="mt-3 space-y-3 text-xs">
                {post.approvalEvents.map((ev) => (
                  <li
                    key={ev.id}
                    className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {ev.action}
                      </span>
                      <span className="text-slate-400">
                        {new Date(ev.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-500">By {ev.actorName ?? 'Demo User'}</p>
                    {ev.comment && (
                      <p className="mt-1 text-slate-700 dark:text-slate-300">{ev.comment}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Confirmation Modals */}
      <ConfirmDialog
        open={rejectOpen}
        title="Reject Post"
        description="Provide a reason explaining what needs to be revised."
        confirmLabel="Reject Post"
        confirmVariant="danger"
        requireInput={{
          label: 'Rejection Reason',
          placeholder: 'e.g., Tone is too aggressive; please remove unverified statistics.',
          minLength: 3,
        }}
        loading={rejectMutation.isPending}
        onConfirm={(reason) => rejectMutation.mutate(reason!)}
        onClose={() => setRejectOpen(false)}
      />

      <ConfirmDialog
        open={overrideOpen}
        title="Override High-Severity Claims"
        description="High-severity unsupported claims were flagged. Enter a written compliance justification to log an override and approve."
        confirmLabel="Log Override & Approve"
        requireInput={{
          label: 'Written Justification (Logged in Audit Trail)',
          placeholder: 'e.g., Legal approved phrasing based on internal batch certificate #42.',
          minLength: 5,
        }}
        loading={approveMutation.isPending}
        onConfirm={(reason) => approveMutation.mutate(reason!)}
        onClose={() => setOverrideOpen(false)}
      />

      <ConfirmDialog
        open={publishConfirmOpen}
        title={publishMode === 'now' ? 'Confirm Immediate Publish' : 'Confirm Scheduled Publish'}
        description={`This will enqueue ${publishPlatforms.length} idempotent delivery job(s) for ${publishPlatforms.join(', ')}${
          publishMode === 'schedule' && scheduledLocal
            ? ` scheduled at ${new Date(scheduledLocal).toLocaleString()}`
            : ''
        }.`}
        confirmLabel={publishMode === 'now' ? 'Publish Now' : 'Schedule Publish'}
        loading={publishMutation.isPending}
        onConfirm={() => publishMutation.mutate()}
        onClose={() => setPublishConfirmOpen(false)}
      />
    </div>
  );
}
