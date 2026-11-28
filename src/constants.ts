import type { Priority } from './types';

export const INBOX_ID = 'inbox';

export const LIST_COLORS = [
  '#e11d48', '#ea580c', '#ca8a04', '#16a34a', '#0891b2',
  '#2563eb', '#7c3aed', '#db2777', '#64748b',
];

export const PRIORITY_COLORS: Record<Priority, string> = {
  1: '#dc2626',
  2: '#ea580c',
  3: '#2563eb',
  4: '#8b929c',
};

export const PRIORITY_NAMES: Record<Priority, string> = {
  1: 'Priority 1 · Urgent',
  2: 'Priority 2 · High',
  3: 'Priority 3 · Medium',
  4: 'Priority 4 · None',
};

export const REMINDER_OPTIONS: { value: number | null; label: string }[] = [
  { value: null, label: 'No reminder' },
  { value: 0, label: 'At due time' },
  { value: 5, label: '5 minutes before' },
  { value: 15, label: '15 minutes before' },
  { value: 30, label: '30 minutes before' },
  { value: 60, label: '1 hour before' },
  { value: 1440, label: '1 day before' },
];

export const FOCUS_MS = 25 * 60_000;
export const BREAK_MS = 5 * 60_000;
