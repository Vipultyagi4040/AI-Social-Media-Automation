import type { ClaimFlag, ValidationResult } from '@postpilot/shared';
import { AlertOctagon, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { ReactNode } from 'react';

export function HighlightedText({
  text,
  flags,
}: {
  text: string;
  flags: ClaimFlag[];
}) {
  if (!flags.length || !text) {
    return <span>{text}</span>;
  }

  // Build non-overlapping highlight matches case-insensitively
  const lower = text.toLowerCase();
  const spans: Array<{ start: number; end: number; severity: ClaimFlag['severity'] }> = [];

  for (const flag of flags) {
    const needle = flag.claim.trim().toLowerCase();
    if (!needle) continue;
    let idx = lower.indexOf(needle);
    while (idx !== -1) {
      spans.push({ start: idx, end: idx + needle.length, severity: flag.severity });
      idx = lower.indexOf(needle, idx + needle.length);
    }
  }

  if (spans.length === 0) return <span>{text}</span>;

  spans.sort((a, b) => a.start - b.start);
  const parts: ReactNode[] = [];
  let cursor = 0;

  for (const span of spans) {
    if (span.start < cursor) continue;
    if (span.start > cursor) {
      parts.push(text.slice(cursor, span.start));
    }
    const cls =
      span.severity === 'high'
        ? 'rounded bg-rose-100 px-1 py-0.5 font-medium text-rose-900 underline decoration-rose-500 dark:bg-rose-950 dark:text-rose-200'
        : 'rounded bg-amber-100 px-1 py-0.5 font-medium text-amber-900 underline decoration-amber-500 dark:bg-amber-950 dark:text-amber-200';
    parts.push(
      <mark key={`${span.start}-${span.end}`} className={cls}>
        {text.slice(span.start, span.end)}
      </mark>,
    );
    cursor = span.end;
  }

  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return <>{parts}</>;
}

export function ValidationPanel({ validation }: { validation: ValidationResult }) {
  if (validation.flags.length === 0) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
        <CheckCircle2 className="h-4 w-4 shrink-0" />
        <span>Claims check passed: no unsupported or risky claims detected.</span>
      </div>
    );
  }

  return (
    <div
      className={`rounded-md border p-3 text-xs ${
        validation.blocked
          ? 'border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/40'
          : 'border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40'
      }`}
    >
      <div className="flex items-center gap-2 font-semibold">
        {validation.blocked ? (
          <AlertOctagon className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
        ) : (
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        )}
        <span
          className={
            validation.blocked
              ? 'text-rose-900 dark:text-rose-200'
              : 'text-amber-900 dark:text-amber-200'
          }
        >
          {validation.summary}
        </span>
      </div>

      <ul className="mt-2 space-y-1.5">
        {validation.flags.map((flag, i) => (
          <li
            key={`${flag.claim}-${i}`}
            className="rounded border border-slate-200/80 bg-white/80 p-2 dark:border-slate-800 dark:bg-slate-900/80"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                  flag.severity === 'high'
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                    : flag.severity === 'medium'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {flag.severity}
              </span>
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                {flag.layer}
              </span>
              <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                &ldquo;{flag.claim}&rdquo;
              </span>
            </div>
            <p className="mt-1 text-slate-600 dark:text-slate-400">{flag.reason}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
