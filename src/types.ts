/**
 * Data model. Everything here is plain JSON so it can be stored in localStorage today
 * and mapped 1:1 to database tables (tasks, lists, completions) when a backend is added.
 */

export type Priority = 1 | 2 | 3 | 4; // 1 = urgent … 4 = none
export type Status = 'todo' | 'in_progress' | 'done';

export type RecurrenceType = 'daily' | 'weekdays' | 'weekly' | 'monthly' | 'yearly' | 'custom';
export interface Recurrence {
  type: RecurrenceType;
  /** Only used for `custom`: repeat every N units. */
  interval: number;
  unit: 'day' | 'week' | 'month' | 'year';
}

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Section {
  id: string;
  name: string;
}

export interface TaskList {
  id: string;
  name: string;
  color: string;
  sections: Section[];
}

export interface Task {
  id: string;
  title: string;
  notes: string;
  listId: string; // 'inbox' or a TaskList id
  sectionId: string | null;
  due: string | null; // YYYY-MM-DD (local)
  time: string | null; // HH:mm (local)
  reminder: number | null; // minutes before due time; null = no reminder
  priority: Priority;
  labels: string[];
  subtasks: Subtask[];
  status: Status;
  progress: number; // 0–100, used while in progress
  recurrence: Recurrence | null;
  order: number; // manual sort position
  createdAt: number;
  completedAt: number | null;
  focusMinutes: number; // total Pomodoro focus time
  shiftCount: number; // times the due date was pushed later (feeds the recommender)
}

/** One entry per completion — also covers each occurrence of a recurring task. */
export interface Completion {
  taskId: string;
  title: string;
  at: number;
}

export type ViewId =
  | 'inbox'
  | 'today'
  | 'upcoming'
  | 'completed'
  | 'stats'
  | 'search'
  | `list:${string}`
  | `label:${string}`;

export type Layout = 'list' | 'board' | 'calendar';
export type SortKey = 'manual' | 'due' | 'priority' | 'name' | 'created';

export interface Filters {
  priority: Priority | null;
  label: string | null;
  date: 'any' | 'overdue' | 'today' | 'week' | 'nodate';
}
