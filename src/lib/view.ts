import type { Filters, SortKey, Task, TaskList, ViewId } from '../types';
import { INBOX_ID } from '../constants';
import { addDaysStr, isOverdue, todayStr } from './dates';

export function viewTitle(view: ViewId, lists: TaskList[], search: string): string {
  if (view === 'inbox') return 'Inbox';
  if (view === 'today') return 'Today';
  if (view === 'upcoming') return 'Upcoming';
  if (view === 'completed') return 'Completed';
  if (view === 'stats') return 'Productivity';
  if (view === 'search') return `Search: “${search}”`;
  if (view.startsWith('list:')) return lists.find((l) => l.id === view.slice(5))?.name ?? 'List';
  return `Label: ${view.slice(6)}`;
}

export function matchesSearch(t: Task, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return (
    t.title.toLowerCase().includes(s) ||
    t.notes.toLowerCase().includes(s) ||
    t.labels.some((l) => l.includes(s)) ||
    t.subtasks.some((st) => st.title.toLowerCase().includes(s))
  );
}

/** Does the task belong to this view (ignoring its done state)? */
export function inScope(t: Task, view: ViewId, search: string): boolean {
  const today = todayStr();
  switch (view) {
    case 'inbox': return t.listId === INBOX_ID;
    case 'today': return !!t.due && t.due <= today;
    case 'upcoming': return !!t.due && t.due > today;
    case 'completed':
    case 'stats': return true;
    case 'search': return matchesSearch(t, search);
  }
  if (view.startsWith('list:')) return t.listId === view.slice(5);
  return t.labels.includes(view.slice(6));
}

export function filtersActive(f: Filters) {
  return f.priority != null || f.label != null || f.date !== 'any';
}

export function applyFilters(list: Task[], f: Filters): Task[] {
  if (!filtersActive(f)) return list;
  const today = todayStr();
  const week = addDaysStr(7);
  return list.filter(
    (t) =>
      (f.priority == null || t.priority === f.priority) &&
      (f.label == null || t.labels.includes(f.label)) &&
      (f.date === 'any' ||
        (f.date === 'overdue' && isOverdue(t)) ||
        (f.date === 'today' && t.due === today) ||
        (f.date === 'week' && !!t.due && t.due >= today && t.due <= week) ||
        (f.date === 'nodate' && !t.due))
  );
}

const dueKey = (t: Task) => (t.due ? `${t.due}T${t.time ?? '99:99'}` : '9999');

export function sortTasks(list: Task[], sort: SortKey): Task[] {
  const arr = [...list];
  switch (sort) {
    case 'manual': return arr.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
    case 'due': return arr.sort((a, b) => dueKey(a).localeCompare(dueKey(b)) || a.priority - b.priority);
    case 'priority': return arr.sort((a, b) => a.priority - b.priority || dueKey(a).localeCompare(dueKey(b)));
    case 'name': return arr.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
    case 'created': return arr.sort((a, b) => b.createdAt - a.createdAt);
  }
}

/** Pre-filled fields for a task added while looking at a view. */
export function defaultsForView(view: ViewId): Partial<Task> {
  if (view === 'today') return { due: todayStr() };
  if (view === 'upcoming') return { due: addDaysStr(1) };
  if (view.startsWith('list:')) return { listId: view.slice(5) };
  if (view.startsWith('label:')) return { labels: [view.slice(6)] };
  return {};
}

export function allLabels(tasks: Task[]): string[] {
  return [...new Set(tasks.flatMap((t) => t.labels))].sort();
}
