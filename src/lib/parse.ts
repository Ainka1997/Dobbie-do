import { addDays, addMonths, addWeeks, getDay, isWeekend, nextDay, nextMonday, startOfMonth } from 'date-fns';
import type { Day } from 'date-fns';
import type { Priority, Recurrence } from '../types';
import { toStr } from './dates';

export interface Parsed {
  title: string;
  due: string | null;
  time: string | null;
  priority: Priority | null;
  listId: string | null;
  labels: string[];
  recurrence: Recurrence | null;
}

const DAY_RE = 'sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?';
const MONTH_RE = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const B = '(?<=\\s)'; // token must start after whitespace
const E = '(?=\\s)'; // …and end before whitespace
const re = (src: string, flags = 'i') => new RegExp(B + src + E, flags);

const dayIndex = (w: string) => DAYS.indexOf(w.slice(0, 3).toLowerCase()) as Day;
const monthIndex = (w: string) => MONTHS.indexOf(w.slice(0, 3).toLowerCase());
/** The given weekday, today included. */
const upcomingDay = (now: Date, d: Day) => (getDay(now) === d ? now : nextDay(now, d));

/**
 * Natural-language quick add, e.g. "Call mom tomorrow 5pm #personal !p1".
 *  - dates: today, tonight, tomorrow, mon/monday, next week, next month, weekend, in 3 days, jan 5, 5 jan, 2026-12-31
 *  - times: 5pm, 5:30pm, 17:00, at 9, noon
 *  - #name → list if one matches, otherwise a label; @name → label
 *  - priority: !p1 … !p4 (or p1 … p4)
 *  - repeat: every day / weekday / week / month / year / monday / 3 days
 */
export function parseQuickAdd(input: string, lists: { id: string; name: string }[], now = new Date()): Parsed {
  let s = ` ${input} `;
  const out: Parsed = { title: '', due: null, time: null, priority: null, listId: null, labels: [], recurrence: null };

  /** Find a match; if `fn` doesn't return false, cut it from the text. */
  const take = (rx: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    const m = s.match(rx);
    if (!m || m.index === undefined) return false;
    if (fn(m) === false) return false;
    s = `${s.slice(0, m.index)} ${s.slice(m.index + m[0].length)}`;
    return true;
  };
  const takeAll = (rx: RegExp, fn: (m: RegExpMatchArray) => void) => {
    while (take(rx, fn)) { /* keep going */ }
  };

  // Priority
  take(re('!?p([1-4])'), (m) => { out.priority = Number(m[1]) as Priority; });

  // #list or #label, @label
  takeAll(re('#([\\p{L}\\p{N}_-]+)', 'iu'), (m) => {
    const tag = m[1].toLowerCase();
    const list = lists.find((l) => l.name.replace(/\s+/g, '').toLowerCase() === tag);
    if (list && !out.listId) out.listId = list.id;
    else if (!out.labels.includes(tag)) out.labels.push(tag);
  });
  takeAll(re('@([\\p{L}\\p{N}_-]+)', 'iu'), (m) => {
    const tag = m[1].toLowerCase();
    if (!out.labels.includes(tag)) out.labels.push(tag);
  });

  // Recurrence
  take(re('every\\s+(\\d+)\\s+(day|week|month|year)s?'), (m) => {
    out.recurrence = { type: 'custom', interval: Math.max(1, Number(m[1])), unit: m[2].toLowerCase() as Recurrence['unit'] };
  }) ||
    take(re('every\\s+(day|weekday|week|month|year)'), (m) => {
      const w = m[1].toLowerCase();
      const type = ({ day: 'daily', weekday: 'weekdays', week: 'weekly', month: 'monthly', year: 'yearly' } as const)[w as 'day'];
      out.recurrence = { type, interval: 1, unit: 'day' };
    }) ||
    take(re(`every\\s+(${DAY_RE})`), (m) => {
      out.recurrence = { type: 'weekly', interval: 1, unit: 'week' };
      out.due = toStr(upcomingDay(now, dayIndex(m[1])));
    });

  // Time
  const setTime = (h: number, min: number) => {
    out.time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  };
  take(re('(?:at\\s+)?(\\d{1,2})(?::([0-5]\\d))?\\s?(am|pm)'), (m) => {
    let h = Number(m[1]);
    if (h < 1 || h > 12) return false;
    if (m[3].toLowerCase() === 'pm' && h !== 12) h += 12;
    if (m[3].toLowerCase() === 'am' && h === 12) h = 0;
    setTime(h, Number(m[2] ?? 0));
  }) ||
    take(re('(?:at\\s+)?([01]?\\d|2[0-3]):([0-5]\\d)'), (m) => setTime(Number(m[1]), Number(m[2]))) ||
    take(re('(?:at\\s+)?(noon|midnight)'), (m) => setTime(m[1].toLowerCase() === 'noon' ? 12 : 0, 0)) ||
    take(re('at\\s+(\\d{1,2})'), (m) => {
      const h = Number(m[1]);
      if (h > 23) return false;
      setTime(h < 7 ? h + 12 : h, 0); // "at 5" → 5 pm
    });

  // Date
  const setDue = (d: Date) => { if (!out.due) out.due = toStr(d); };
  const P = '(?:(?:on|by|due)\\s+)?';
  take(re(`${P}day after tomorrow`), () => setDue(addDays(now, 2))) ||
    take(re(`${P}(today|tod)`), () => setDue(now)) ||
    take(re('tonight'), () => { setDue(now); if (!out.time) setTime(20, 0); }) ||
    take(re(`${P}(tomorrow|tmrw?|tom)`), () => setDue(addDays(now, 1))) ||
    take(re(`${P}next week`), () => setDue(nextMonday(now))) ||
    take(re(`${P}next month`), () => setDue(startOfMonth(addMonths(now, 1)))) ||
    take(re(`${P}(?:this\\s+)?weekend`), () => setDue(upcomingDay(now, 6))) ||
    take(re('in\\s+(\\d+)\\s+(day|week|month)s?'), (m) => {
      const n = Number(m[1]);
      const u = m[2].toLowerCase();
      setDue(u === 'day' ? addDays(now, n) : u === 'week' ? addWeeks(now, n) : addMonths(now, n));
    }) ||
    take(re(`(?:(on|next|this|by)\\s+)?(${DAY_RE})`), (m) => {
      // Abbreviations like "sun"/"sat" only count when written as "on sat", "next sun"…
      if (!m[1] && m[2].length <= 4) return false;
      setDue(m[1]?.toLowerCase() === 'next' ? nextDay(now, dayIndex(m[2])) : upcomingDay(now, dayIndex(m[2])));
    }) ||
    take(re(`${P}(${MONTH_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`), (m) =>
      setMonthDay(monthIndex(m[1]), Number(m[2]), m[3])) ||
    take(re(`${P}(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_RE})(?:\\s+(\\d{4}))?`), (m) =>
      setMonthDay(monthIndex(m[2]), Number(m[1]), m[3])) ||
    take(re(`${P}(\\d{4})-(\\d{2})-(\\d{2})`), (m) => {
      const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      if (Number.isNaN(d.getTime())) return false;
      setDue(d);
    });

  function setMonthDay(month: number, day: number, year?: string): boolean | void {
    if (day < 1 || day > 31) return false;
    let d = new Date(year ? Number(year) : now.getFullYear(), month, day);
    if (!year && toStr(d) < toStr(now)) d = new Date(now.getFullYear() + 1, month, day);
    setDue(d);
  }

  // Sensible defaults
  if (out.time && !out.due) {
    const passed = new Date(`${toStr(now)}T${out.time}:00`).getTime() < now.getTime();
    out.due = toStr(passed ? addDays(now, 1) : now);
  }
  if (out.recurrence && !out.due) out.due = toStr(now);
  if (out.recurrence?.type === 'weekdays' && out.due) {
    let d = new Date(`${out.due}T00:00:00`);
    while (isWeekend(d)) d = addDays(d, 1);
    out.due = toStr(d);
  }

  out.title = s.replace(/\s+/g, ' ').replace(/\s+(at|on|by|due)$/i, '').trim();
  return out;
}
