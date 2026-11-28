import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { addDays, addWeeks, format, startOfDay, startOfWeek } from 'date-fns';
import { useStore } from '../store';
import { isOverdue, toStr } from '../lib/dates';

function Bars({ data, label }: { data: { key: string; label: string; value: number; current?: boolean }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure>
      <div role="img" aria-label={`${label}: ${data.map((d) => `${d.label} ${d.value}`).join(', ')}`} className="flex h-40 items-end gap-2">
        {data.map((d) => (
          <div key={d.key} className="flex h-full flex-1 flex-col items-center justify-end gap-1" aria-hidden>
            <span className="text-xs font-medium tabular-nums text-muted">{d.value || ''}</span>
            <div
              className={`w-full max-w-10 rounded-t-md transition-[height] ${d.current ? 'bg-accent' : 'bg-accent/45'}`}
              style={{ height: `${Math.max(d.value ? 6 : 2, (d.value / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-2 border-t border-line pt-1.5" aria-hidden>
        {data.map((d) => (
          <span key={d.key} className={`flex-1 text-center text-xs ${d.current ? 'font-semibold' : 'text-muted'}`}>{d.label}</span>
        ))}
      </div>
    </figure>
  );
}

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export default function StatsView() {
  const completions = useStore((s) => s.completions);
  const tasks = useStore((s) => s.tasks);

  const s = useMemo(() => {
    const today = startOfDay(new Date());
    const perDay = new Map<string, number>();
    for (const c of completions) {
      const k = toStr(new Date(c.at));
      perDay.set(k, (perDay.get(k) ?? 0) + 1);
    }
    const last7 = Array.from({ length: 7 }, (_, i) => {
      const d = addDays(today, i - 6);
      return { key: toStr(d), label: i === 6 ? 'Today' : format(d, 'EEE'), value: perDay.get(toStr(d)) ?? 0, current: i === 6 };
    });
    const weekStart = startOfWeek(today, { weekStartsOn: 1 });
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const start = addWeeks(weekStart, i - 7);
      const end = addWeeks(start, 1).getTime();
      return {
        key: toStr(start),
        label: format(start, 'd MMM'),
        value: completions.filter((c) => c.at >= start.getTime() && c.at < end).length,
        current: i === 7,
      };
    });

    // streaks: consecutive days with ≥1 completion (today may still be pending)
    let streak = 0;
    let d = perDay.has(toStr(today)) ? today : addDays(today, -1);
    while (perDay.has(toStr(d))) { streak++; d = addDays(d, -1); }
    const days = [...perDay.keys()].sort();
    let best = 0, run = 0, prev: string | null = null;
    for (const k of days) {
      run = prev && toStr(addDays(new Date(`${prev}T00:00:00`), 1)) === k ? run + 1 : 1;
      best = Math.max(best, run);
      prev = k;
    }
    const focus = tasks.reduce((n, t) => n + t.focusMinutes, 0);
    return {
      last7, weeks, streak, best,
      today: perDay.get(toStr(today)) ?? 0,
      thisWeek: weeks[7].value,
      open: tasks.filter((t) => t.status !== 'done').length,
      inProgress: tasks.filter((t) => t.status === 'in_progress').length,
      overdue: tasks.filter(isOverdue).length,
      focus,
    };
  }, [completions, tasks]);

  return (
    <div className="mx-auto max-w-4xl px-3 py-4 md:px-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Completed today" value={s.today} />
        <Stat label="This week" value={s.thisWeek} hint="since Monday" />
        <Stat label="Current streak" value={<>{s.streak} {s.streak > 0 && '🔥'}</>} hint={`Best: ${s.best} day${s.best === 1 ? '' : 's'}`} />
        <Stat label="Focus time" value={`${Math.floor(s.focus / 60)}h ${s.focus % 60}m`} hint="from Pomodoro sessions" />
        <Stat label="Open tasks" value={s.open} />
        <Stat label="In progress" value={s.inProgress} />
        <Stat label="Overdue" value={<span className={s.overdue ? 'text-danger' : ''}>{s.overdue}</span>} />
        <Stat label="All-time completions" value={completions.length} />
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="mb-4 text-sm font-semibold">Completed per day</h2>
          <Bars label="Tasks completed per day, last 7 days" data={s.last7} />
        </section>
        <section className="rounded-2xl border border-line bg-surface p-4">
          <h2 className="mb-4 text-sm font-semibold">Completed per week</h2>
          <Bars label="Tasks completed per week, last 8 weeks" data={s.weeks} />
        </section>
      </div>
    </div>
  );
}
