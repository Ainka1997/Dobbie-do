/**
 * Reschedule recommender — advisory only. Nothing here changes data; it returns suggestions
 * that the UI shows with explicit "Move" / "Keep" buttons.
 *
 * How it decides:
 *  1. Capacity — how many tasks you usually finish per day (learned from your completions,
 *     or set manually; 5 until there's enough history).
 *  2. Load — today's open tasks (incl. overdue), with in-progress tasks counting only their remaining part.
 *  3. If load > capacity, rank today's movable tasks by how deferrable they are:
 *     P(rescheduled) from a model trained on 5,000 historical tasks (priority, repeat type, lead time),
 *     blended with how often *you* reschedule tasks of that priority.
 *  4. For each suggested move, pick the lightest day within the typical reschedule window.
 */
import { addDays, differenceInCalendarDays, startOfDay } from 'date-fns';
import model from './model.json';
import type { Completion, Priority, Task } from '../../types';
import { formatTime, fromStr, friendlyDate, toStr, todayStr } from '../dates';

type PriorityName = 'Urgent' | 'High' | 'Medium' | 'Low';
type RepeatClass = 'None' | 'Daily' | 'Weekly' | 'Bi-weekly' | 'Monthly';

const PRIORITY_NAME: Record<Priority, PriorityName> = { 1: 'Urgent', 2: 'High', 3: 'Medium', 4: 'Low' };
export const DEFAULT_CAPACITY = 5;

// ---------- model ----------

function repeatClass(t: Task): RepeatClass {
  const r = t.recurrence;
  if (!r) return 'None';
  switch (r.type) {
    case 'daily':
    case 'weekdays': return 'Daily';
    case 'weekly': return 'Weekly';
    case 'monthly':
    case 'yearly': return 'Monthly';
    case 'custom': {
      const days = r.interval * { day: 1, week: 7, month: 30, year: 365 }[r.unit];
      return days <= 1 ? 'Daily' : days <= 7 ? 'Weekly' : days <= 14 ? 'Bi-weekly' : 'Monthly';
    }
  }
}

/** Days between creating the task and its due date (the dataset's "allocated lead days"). */
export function leadDays(t: Task): number {
  if (!t.due) return 0;
  return Math.max(0, differenceInCalendarDays(fromStr(t.due), startOfDay(new Date(t.createdAt))));
}

/** Must match features() in scripts/train-recommender.mjs. */
function features(t: Task): number[] {
  const p = PRIORITY_NAME[t.priority];
  const r = repeatClass(t);
  const lead = Math.min(leadDays(t), 30) / 10;
  return [1, +(p === 'Urgent'), +(p === 'High'), +(p === 'Low'),
    +(r === 'Daily'), +(r === 'Weekly'), +(r === 'Bi-weekly'), +(r === 'Monthly'), lead, lead * lead];
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const predict = (w: number[], x: number[]) => sigmoid(w.reduce((s, wi, i) => s + wi * x[i], 0));

/** Historical chance that a task like this gets rescheduled. */
export const shiftProbability = (t: Task) => predict(model.shift, features(t));
/** Historical chance that a task like this is finished late. */
export const delayProbability = (t: Task) => predict(model.delay, features(t));

/**
 * Model prior blended with the user's own behaviour for this priority
 * (Bayesian average: the model counts as 10 "virtual" tasks).
 */
export function personalShiftProbability(t: Task, all: Task[]): { p: number; personal: number } {
  const prior = shiftProbability(t);
  const history = all.filter((x) => x.id !== t.id && x.priority === t.priority && (x.status === 'done' || x.shiftCount > 0));
  const shifted = history.filter((x) => x.shiftCount > 0).length;
  const K = 10;
  return { p: (shifted + K * prior) / (history.length + K), personal: history.length };
}

// ---------- capacity & load ----------

export interface Capacity { value: number; source: 'manual' | 'learned' | 'default'; activeDays: number }

export function dailyCapacity(completions: Completion[], manual: number | null): Capacity {
  const since = addDays(startOfDay(new Date()), -28).getTime();
  const perDay = new Map<string, number>();
  for (const c of completions) {
    if (c.at < since) continue;
    const k = toStr(new Date(c.at));
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  const counts = [...perDay.values()].sort((a, b) => a - b);
  if (manual) return { value: manual, source: 'manual', activeDays: counts.length };
  if (counts.length >= 5) {
    const median = counts[Math.floor(counts.length / 2)];
    return { value: Math.max(2, median), source: 'learned', activeDays: counts.length };
  }
  return { value: DEFAULT_CAPACITY, source: 'default', activeDays: counts.length };
}

/** How much of a "task slot" this task still takes up. */
export const effort = (t: Task) => (t.status === 'in_progress' ? Math.max(0.25, (100 - t.progress) / 100) : 1);

const openOn = (tasks: Task[], date: string, today: string) =>
  tasks.filter((t) => t.status !== 'done' && t.due && (date === today ? t.due <= today : t.due === date));

export const loadOn = (tasks: Task[], date: string, today = todayStr()) =>
  openOn(tasks, date, today).reduce((s, t) => s + effort(t), 0);

// ---------- suggestions ----------

export interface MoveSuggestion {
  task: Task;
  to: string;
  pShift: number;
  pDelay: number;
  reasons: string[];
}

export interface TodayPlan {
  capacity: Capacity;
  load: number;
  count: number;
  /** Load above capacity (0 if within). */
  over: number;
  /** Free slots today (0 if full). */
  spare: number;
  moves: MoveSuggestion[];
}

/** Things we never suggest moving. */
function movable(t: Task): boolean {
  if (t.priority === 1) return false; // urgent
  if (t.time) return false; // fixed appointment
  const r = repeatClass(t);
  return r !== 'Daily'; // the next occurrence is tomorrow anyway
}

/** Lightest day in the next `horizon` days, preferring sooner. */
function pickDay(tasks: Task[], cap: number, horizon: number, extra: Map<string, number>, today: string, weight: number): { date: string; load: number } {
  let best = { date: toStr(addDays(fromStr(today), 1)), load: Infinity, cost: Infinity };
  for (let d = 1; d <= horizon; d++) {
    const date = toStr(addDays(fromStr(today), d));
    const load = loadOn(tasks, date, today) + (extra.get(date) ?? 0);
    const cost = load / cap + 0.12 * d + (load + weight > cap ? 2 : 0);
    if (cost < best.cost) best = { date, load, cost };
  }
  return { date: best.date, load: best.load };
}

const horizonFor = (t: Task) =>
  Math.min(7, Math.max(2, Math.round(model.avgShiftDays[PRIORITY_NAME[t.priority]])));

/** Shown as a rounded %, capped so the UI never claims certainty. */
const pct = (p: number) => `${Math.min(95, Math.max(1, Math.round(p * 100)))}%`;
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function planToday(tasks: Task[], completions: Completion[], manualCapacity: number | null, kept: Set<string>): TodayPlan {
  const today = todayStr();
  const capacity = dailyCapacity(completions, manualCapacity);
  const todays = openOn(tasks, today, today);
  const load = todays.reduce((s, t) => s + effort(t), 0);
  const over = Math.max(0, load - capacity.value);
  const plan: TodayPlan = { capacity, load, count: todays.length, over, spare: Math.max(0, Math.floor(capacity.value - load)), moves: [] };
  if (over <= 0) return plan;

  const ranked = todays
    .filter((t) => movable(t) && !kept.has(t.id))
    .map((t) => {
      const { p, personal } = personalShiftProbability(t, tasks);
      const d = delayProbability(t);
      const startedPenalty = t.status === 'in_progress' ? 0.15 : 0;
      const subPenalty = t.subtasks.some((s) => s.done) ? 0.1 : 0;
      // deferrable (often rescheduled) + likely to slip anyway → best candidates to move
      return { t, p, d, personal, score: p + 0.5 * d - startedPenalty - subPenalty };
    })
    .sort((a, b) => b.score - a.score || b.t.priority - a.t.priority);

  const extra = new Map<string, number>();
  let freed = 0;
  for (const c of ranked) {
    if (freed >= over) break;
    const w = effort(c.t);
    const { date, load: targetLoad } = pickDay(tasks, capacity.value, horizonFor(c.t), extra, today, w);
    extra.set(date, (extra.get(date) ?? 0) + w);
    freed += w;

    const reasons: string[] = [];
    const overdueDays = differenceInCalendarDays(fromStr(today), fromStr(c.t.due!));
    if (overdueDays > 0) reasons.push(`Already ${plural(overdueDays, 'day')} overdue — a realistic new date beats a red one`);
    reasons.push(
      `${PRIORITY_NAME[c.t.priority]} priority${c.t.recurrence ? ', repeating' : ''} — tasks like this get rescheduled ${pct(c.p)} of the time` +
        (c.personal >= 3 ? ' (based on past data and your own habits)' : '')
    );
    if (c.d >= 0.5) reasons.push(`Similar tasks finish late ${pct(c.d)} of the time — a lighter day gives it a better chance`);
    if (c.t.status === 'in_progress') reasons.push(`Already ${c.t.progress}% done, so only the rest moves`);
    reasons.push(`${friendlyDate(date)} has ${targetLoad === 0 ? 'nothing' : plural(Math.round(targetLoad), 'task')} planned`);
    plan.moves.push({ task: c.t, to: date, pShift: c.p, pDelay: c.d, reasons });
  }
  return plan;
}

export interface NewTaskHint { to: string; message: string }

/** Called while typing a new task: if it lands on an already-full today, suggest a lighter day. */
export function hintForNewTask(
  draft: Pick<Task, 'priority' | 'due' | 'time' | 'recurrence'>,
  tasks: Task[],
  completions: Completion[],
  manualCapacity: number | null
): NewTaskHint | null {
  const today = todayStr();
  if (draft.due !== today) return null;
  const probe: Task = { ...draftTask, ...draft, createdAt: Date.now() };
  if (!movable(probe)) return null;
  const cap = dailyCapacity(completions, manualCapacity).value;
  const load = loadOn(tasks, today, today);
  if (load + 1 <= cap) return null;
  const { date, load: targetLoad } = pickDay(tasks, cap, horizonFor(probe), new Map(), today, 1);
  return {
    to: date,
    message: `Today already has ${plural(Math.round(load), 'task')} and you usually finish about ${cap}. ` +
      `${friendlyDate(date)} has ${targetLoad === 0 ? 'nothing' : plural(Math.round(targetLoad), 'task')} planned.`,
  };
}

// minimal task shape for the probe above
const draftTask: Task = {
  id: 'draft', title: '', notes: '', listId: 'inbox', sectionId: null, due: null, time: null, reminder: null,
  priority: 4, labels: [], subtasks: [], status: 'todo', progress: 0, recurrence: null, order: 0,
  createdAt: 0, completedAt: null, focusMinutes: 0, shiftCount: 0,
};

/** One-line label used in the task detail panel. */
export function riskLabel(t: Task): string | null {
  if (t.status === 'done' || !t.due) return null;
  const p = delayProbability(t);
  if (p < 0.6) return null;
  return `Tasks like this finish late ${pct(p)} of the time${t.time ? ` — protect ${formatTime(t.time)}` : ' — consider starting early'}.`;
}

export const modelInfo = model.trainedOn;
export const modelMetrics = model.metrics;
