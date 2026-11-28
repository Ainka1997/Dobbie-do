import {
  addDays, addMonths, addWeeks, addYears, differenceInCalendarDays, format,
  isBefore, isWeekend, parseISO, startOfDay,
} from 'date-fns';
import type { Recurrence, Task } from '../types';

export const toStr = (d: Date) => format(d, 'yyyy-MM-dd');
export const fromStr = (s: string) => parseISO(s);
export const todayStr = () => toStr(new Date());
export const addDaysStr = (n: number) => toStr(addDays(new Date(), n));

export function isOverdue(t: Task): boolean {
  if (!t.due || t.status === 'done') return false;
  const today = todayStr();
  if (t.due < today) return true;
  if (t.due === today && t.time) return new Date(`${t.due}T${t.time}:00`).getTime() < Date.now();
  return false;
}

export function friendlyDate(s: string): string {
  const d = fromStr(s);
  const diff = differenceInCalendarDays(d, new Date());
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return format(d, 'EEEE');
  return format(d, d.getFullYear() === new Date().getFullYear() ? 'd MMM' : 'd MMM yyyy');
}

export const formatTime = (t: string) => format(new Date(`2000-01-01T${t}:00`), 'h:mm a');

function step(d: Date, r: Recurrence): Date {
  switch (r.type) {
    case 'daily':
      return addDays(d, 1);
    case 'weekdays': {
      let n = addDays(d, 1);
      while (isWeekend(n)) n = addDays(n, 1);
      return n;
    }
    case 'weekly':
      return addWeeks(d, 1);
    case 'monthly':
      return addMonths(d, 1);
    case 'yearly':
      return addYears(d, 1);
    case 'custom': {
      const n = Math.max(1, r.interval || 1);
      if (r.unit === 'day') return addDays(d, n);
      if (r.unit === 'week') return addWeeks(d, n);
      if (r.unit === 'month') return addMonths(d, n);
      return addYears(d, n);
    }
  }
}

/** Next due date after `due`, never in the past. */
export function nextOccurrence(due: string, r: Recurrence): string {
  const today = startOfDay(new Date());
  let n = step(fromStr(due), r);
  for (let i = 0; isBefore(n, today) && i < 5000; i++) n = step(n, r);
  return toStr(n);
}

export function recurrenceLabel(r: Recurrence): string {
  switch (r.type) {
    case 'daily': return 'Every day';
    case 'weekdays': return 'Every weekday';
    case 'weekly': return 'Every week';
    case 'monthly': return 'Every month';
    case 'yearly': return 'Every year';
    case 'custom': return `Every ${r.interval} ${r.unit}${r.interval === 1 ? '' : 's'}`;
  }
}
