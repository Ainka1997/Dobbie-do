import { useMemo } from 'react';
import { format } from 'date-fns';
import { ArrowRight, Gauge, Lightbulb } from 'lucide-react';
import { act, useStore } from '../store';
import { fromStr, friendlyDate, todayStr } from '../lib/dates';
import { planToday } from '../lib/recommend';
import type { TodayPlan } from '../lib/recommend';
import { usePopover } from './ui';

/** Today's plan + recommendations (recomputed whenever tasks change). */
export function useTodayPlan(): { plan: TodayPlan; keptAll: boolean; keptCount: number } {
  const tasks = useStore((s) => s.tasks);
  const completions = useStore((s) => s.completions);
  const manual = useStore((s) => s.dailyCapacity);
  const recKept = useStore((s) => s.recKept);
  return useMemo(() => {
    const kept = recKept.date === todayStr() ? recKept : { ids: [], all: false };
    return {
      plan: planToday(tasks, completions, manual, new Set(kept.ids)),
      keptAll: kept.all,
      keptCount: kept.ids.length,
    };
  }, [tasks, completions, manual, recKept]);
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function CapacityPicker({ plan }: { plan: TodayPlan }) {
  const manual = useStore((s) => s.dailyCapacity);
  const pop = usePopover();
  const { capacity } = plan;
  const label = capacity.source === 'learned' ? 'learned from your history' : capacity.source === 'manual' ? 'set by you' : 'default until we learn your pace';
  return (
    <div ref={pop.ref} className="relative">
      <button type="button" aria-expanded={pop.open} onClick={() => pop.setOpen(!pop.open)}
        className="text-xs text-muted underline decoration-dotted underline-offset-2 hover:text-fg">
        usual pace ~{capacity.value}/day
      </button>
      {pop.open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-64 rounded-2xl border border-line bg-surface p-4 text-sm shadow-xl anim-pop-in">
          <label className="block text-xs font-medium text-muted">
            Tasks you can usually finish in a day
            <select className="field mt-1" value={manual ?? ''}
              onChange={(e) => act().setDailyCapacity(e.target.value ? Number(e.target.value) : null)}>
              <option value="">Auto ({capacity.source === 'manual' ? 'learn from history' : `${capacity.value}, ${label}`})</option>
              {Array.from({ length: 15 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n} per day</option>)}
            </select>
          </label>
          <p className="mt-2 text-xs text-muted">
            Auto uses the median number of tasks you completed on your active days over the last 4 weeks
            ({capacity.activeDays} active day{capacity.activeDays === 1 ? '' : 's'} so far; needs 5).
          </p>
        </div>
      )}
    </div>
  );
}

export default function SmartPlan() {
  const { plan, keptAll, keptCount } = useTodayPlan();
  const { capacity, load, count, over, moves } = plan;
  if (!count) return null;

  const ratio = load / capacity.value;
  const tone = ratio <= 1 ? 'bg-success' : ratio <= 1.3 ? 'bg-warn' : 'bg-danger';
  const showMoves = over > 0 && moves.length > 0 && !keptAll;

  return (
    <section aria-label="Today's workload and suggestions" className="mb-5 rounded-2xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Gauge size={18} className="text-muted" aria-hidden />
        <h2 className="text-sm font-semibold">
          {over > 0 ? 'Today looks heavy' : 'Today’s workload'}
        </h2>
        <span className="text-sm tabular-nums text-muted">
          {count} task{count === 1 ? '' : 's'}{load !== count ? ` (≈${fmt(load)} left)` : ''}
        </span>
        <span className="ml-auto"><CapacityPicker plan={plan} /></span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" role="meter" aria-valuemin={0}
        aria-valuemax={capacity.value} aria-valuenow={load} aria-label={`Load ${fmt(load)} of ${capacity.value} tasks`}>
        <div className={`h-full rounded-full transition-[width] ${tone}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
      </div>

      {showMoves && (
        <>
          <p className="mt-3 flex items-start gap-2 text-sm">
            <Lightbulb size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden />
            <span>
              Moving {moves.length === 1 ? 'this task' : `these ${moves.length} tasks`} would bring today back to your usual pace.
              <span className="text-muted"> Suggestions only — nothing changes unless you choose.</span>
            </span>
          </p>
          <ul className="mt-3 space-y-2">
            {moves.map((m) => (
              <li key={m.task.id} className="rounded-xl border border-line bg-bg p-3 anim-in">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium hover:underline"
                    onClick={() => act().select(m.task.id)}>
                    {m.task.title}
                  </button>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-accent">
                    <ArrowRight size={13} aria-hidden /> {friendlyDate(m.to)}
                    <span className="font-normal text-muted">{format(fromStr(m.to), 'd MMM')}</span>
                  </span>
                </div>
                <ul className="mt-1.5 space-y-0.5 text-xs text-muted">
                  {m.reasons.map((r) => <li key={r}>• {r}</li>)}
                </ul>
                <div className="mt-2.5 flex gap-2">
                  <button type="button" onClick={() => act().acceptMoves([{ id: m.task.id, to: m.to }])}
                    className="rounded-lg bg-accent px-3 py-1 text-xs font-semibold text-accent-fg">
                    Move to {friendlyDate(m.to)}
                  </button>
                  <button type="button" onClick={() => act().keepTask(m.task.id)}
                    className="rounded-lg border border-line px-3 py-1 text-xs font-medium hover:border-fg">
                    Keep today
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
            {moves.length > 1 && (
              <button type="button" onClick={() => act().acceptMoves(moves.map((m) => ({ id: m.task.id, to: m.to })))}
                className="rounded-lg border border-accent px-3 py-1.5 text-sm font-semibold text-accent hover:bg-accent/10">
                Apply all {moves.length}
              </button>
            )}
            <button type="button" onClick={() => act().keepPlan()}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-muted hover:bg-surface-2 hover:text-fg">
              Keep my plan
            </button>
          </div>
        </>
      )}

      {over > 0 && !showMoves && (
        <p className="mt-3 text-sm text-muted">
          {keptAll ? 'You’re keeping your full plan today — go get it! ' :
            'You’re above your usual pace, but the remaining tasks are urgent, timed, repeating daily or ones you chose to keep. '}
          {(keptAll || keptCount > 0) && (
            <button type="button" className="font-medium text-accent hover:underline" onClick={() => act().resetKept()}>
              Show suggestions again
            </button>
          )}
        </p>
      )}
      {over <= 0 && (
        <p className="mt-2 text-xs text-muted">
          Within your usual pace{plan.spare > 0 ? ` — room for about ${plan.spare} more` : ''}.
        </p>
      )}
    </section>
  );
}
