import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Completion, Filters, Layout, SortKey, Status, Subtask, Task, TaskList, ViewId } from '../types';
import { FOCUS_MS, INBOX_ID, LIST_COLORS } from '../constants';
import { friendlyDate, nextOccurrence, todayStr } from '../lib/dates';
import type { ImportRow } from '../lib/io';
import { localStorageAdapter } from './storage';

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);

export function makeTask(p: Partial<Task> = {}): Task {
  const now = Date.now();
  return {
    id: uid(), title: '', notes: '', listId: INBOX_ID, sectionId: null,
    due: null, time: null, reminder: null, priority: 4, labels: [], subtasks: [],
    status: 'todo', progress: 0, recurrence: null, order: now, createdAt: now,
    completedAt: null, focusMinutes: 0, shiftCount: 0,
    ...p,
  };
}

export type Theme = 'system' | 'light' | 'dark';
export interface Toast { id: string; message: string; undo?: () => void }
export interface FocusState { taskId: string; mode: 'focus' | 'break'; endsAt: number | null; remaining: number }
interface Data { tasks: Task[]; lists: TaskList[]; completions: Completion[] }

export interface State extends Data {
  // persisted preferences
  notified: string[];
  theme: Theme;
  layout: Layout;
  sort: SortKey;
  filters: Filters;
  view: ViewId;
  myDayDismissed: string | null;
  /** Tasks/day; null = learn it from completions. */
  dailyCapacity: number | null;
  /** Recommendations the user chose to ignore — reset every day. */
  recKept: { date: string; ids: string[]; all: boolean };
  // session UI state
  prevView: ViewId;
  selectedId: string | null;
  search: string;
  sidebarOpen: boolean;
  quickAdd: { open: boolean; defaults: Partial<Task> };
  helpOpen: boolean;
  toasts: Toast[];
  focus: FocusState | null;

  setView: (v: ViewId) => void;
  select: (id: string | null) => void;
  setSearch: (q: string) => void;
  toggleSidebar: (open?: boolean) => void;
  openQuickAdd: (defaults?: Partial<Task>) => void;
  closeQuickAdd: () => void;
  setHelp: (open: boolean) => void;
  setTheme: (t: Theme) => void;
  setLayout: (l: Layout) => void;
  setSort: (s: SortKey) => void;
  setFilters: (f: Partial<Filters>) => void;
  dismissMyDay: () => void;
  toast: (message: string, undo?: () => void) => void;
  dismissToast: (id: string) => void;

  addTask: (p: Partial<Task>) => string;
  updateTask: (id: string, patch: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  toggleComplete: (id: string) => void;
  setStatus: (id: string, s: Status) => void;
  commitProgress: (id: string, progress: number) => void;
  setOrder: (ids: string[]) => void;
  clearCompleted: () => void;
  addSubtask: (taskId: string, title: string) => void;
  updateSubtask: (taskId: string, subId: string, patch: Partial<Subtask>) => void;
  deleteSubtask: (taskId: string, subId: string) => void;

  addList: (name: string) => string;
  updateList: (id: string, patch: Partial<Omit<TaskList, 'id'>>) => void;
  deleteList: (id: string) => void;
  reorderLists: (ids: string[]) => void;
  addSection: (listId: string, name: string) => void;
  renameSection: (listId: string, sectionId: string, name: string) => void;
  deleteSection: (listId: string, sectionId: string) => void;

  markNotified: (key: string) => void;
  replaceData: (d: Data) => void;
  importRows: (rows: ImportRow[]) => number;
  startFocus: (taskId: string) => void;
  setFocus: (f: FocusState | null) => void;
  addFocusMinutes: (taskId: string, minutes: number) => void;

  setDailyCapacity: (n: number | null) => void;
  /** Accept one or more "move to another day" recommendations (with Undo). */
  acceptMoves: (moves: { id: string; to: string }[]) => void;
  /** Ignore a recommendation for this task today. */
  keepTask: (id: string) => void;
  /** Ignore all recommendations for today. */
  keepPlan: () => void;
  resetKept: () => void;
}

// ---------- first-run data ----------

const LEGACY_KEY = 'todo-app-v1'; // the earlier "Today's Work" version of this app

function initialData(): Data {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (raw) {
      const old = JSON.parse(raw) as Record<string, { text: string; status: string; progress: number }[]>;
      const tasks: Task[] = [];
      const completions: Completion[] = [];
      let i = 0;
      for (const [day, items] of Object.entries(old)) {
        for (const o of items ?? []) {
          const status: Status = o.status === 'done' ? 'done' : o.status === 'partial' ? 'in_progress' : 'todo';
          const at = new Date(`${day}T12:00:00`).getTime();
          const t = makeTask({ title: o.text, due: day, status, progress: o.progress ?? 0, order: i++,
            completedAt: status === 'done' ? at : null });
          tasks.push(t);
          if (status === 'done') completions.push({ taskId: t.id, title: t.title, at });
        }
      }
      if (tasks.length) return { tasks, lists: defaultLists(), completions };
    }
  } catch {
    /* ignore malformed legacy data */
  }
  return seed();
}

function defaultLists(): TaskList[] {
  return [
    { id: uid(), name: 'Personal', color: LIST_COLORS[5], sections: [] },
    { id: uid(), name: 'Work', color: LIST_COLORS[6], sections: [] },
  ];
}

function seed(): Data {
  const lists = defaultLists();
  const [personal, work] = lists;
  const today = todayStr();
  const t = (p: Partial<Task>, order: number) => makeTask({ order, ...p });
  return {
    lists,
    completions: [],
    tasks: [
      t({ title: 'Welcome! Press Q or Ctrl+K to quick-add a task', notes: 'Quick add understands dates, times, #lists, @labels, !p1–!p4 priorities and “every …” repeats.' }, 0),
      t({ title: 'Try typing: Call mom tomorrow 5pm #personal !p1' }, 1),
      t({ title: 'Half done? Drag this slider to track progress', status: 'in_progress', progress: 40 }, 2),
      t({ title: 'On your phone: swipe right to complete, left to delete' }, 3),
      t({ title: 'Press ? to see every keyboard shortcut', priority: 3 }, 4),
      t({ title: 'Plan the week', listId: work.id, due: today, priority: 2,
        subtasks: [{ id: uid(), title: 'Review last week', done: true }, { id: uid(), title: 'Pick three priorities', done: false }] }, 5),
      t({ title: 'Go for a walk', listId: personal.id, due: today, time: '18:00', reminder: 0, labels: ['health'],
        recurrence: { type: 'daily', interval: 1, unit: 'day' } }, 6),
    ],
  };
}

const initial = initialData();

// ---------- store ----------

export const useStore = create<State>()(
  persist(
    (set, get) => {
      /** Capture the data now; calling the result restores it (used for Undo). */
      const snapshot = () => {
        const { tasks, lists, completions } = get();
        return () => set({ tasks, lists, completions });
      };
      const patchTask = (id: string, patch: Partial<Task>) =>
        set((s) => ({
          tasks: s.tasks.map((t) => {
            if (t.id !== id) return t;
            // pushing an existing due date later counts as a reschedule
            const pushed = patch.due && t.due && patch.due > t.due && t.status !== 'done';
            return { ...t, ...patch, ...(pushed ? { shiftCount: t.shiftCount + 1 } : {}) };
          }),
        }));
      const keptToday = () => {
        const k = get().recKept;
        return k.date === todayStr() ? k : { date: todayStr(), ids: [], all: false };
      };
      const reopen = (t: Task, status: Status = 'todo', progress = 0) =>
        set((s) => {
          // drop the most recent completion record for this task
          const idx = s.completions.map((c) => c.taskId).lastIndexOf(t.id);
          return {
            tasks: s.tasks.map((x) => (x.id === t.id ? { ...x, status, progress, completedAt: null } : x)),
            completions: idx >= 0 ? s.completions.filter((_, i) => i !== idx) : s.completions,
          };
        });

      return {
        ...initial,
        notified: [],
        theme: 'system',
        layout: 'list',
        sort: 'manual',
        filters: { priority: null, label: null, date: 'any' },
        view: 'today',
        myDayDismissed: null,
        dailyCapacity: null,
        recKept: { date: '', ids: [], all: false },
        prevView: 'today',
        selectedId: null,
        search: '',
        sidebarOpen: typeof window === 'undefined' ? true : window.innerWidth >= 768,
        quickAdd: { open: false, defaults: {} },
        helpOpen: false,
        toasts: [],
        focus: null,

        setView: (view) => set({ view, search: view === 'search' ? get().search : '', selectedId: null }),
        select: (selectedId) => set({ selectedId }),
        setSearch: (q) => {
          const { view, prevView } = get();
          if (q && view !== 'search') set({ search: q, prevView: view, view: 'search' });
          else if (!q && view === 'search') set({ search: '', view: prevView });
          else set({ search: q });
        },
        toggleSidebar: (open) => set((s) => ({ sidebarOpen: open ?? !s.sidebarOpen })),
        openQuickAdd: (defaults = {}) => set({ quickAdd: { open: true, defaults } }),
        closeQuickAdd: () => set({ quickAdd: { open: false, defaults: {} } }),
        setHelp: (helpOpen) => set({ helpOpen }),
        setTheme: (theme) => set({ theme }),
        setLayout: (layout) => set({ layout }),
        setSort: (sort) => set({ sort }),
        setFilters: (f) => set((s) => ({ filters: { ...s.filters, ...f } })),
        dismissMyDay: () => set({ myDayDismissed: todayStr() }),
        toast: (message, undo) => set((s) => ({ toasts: [...s.toasts.slice(-2), { id: uid(), message, undo }] })),
        dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

        addTask: (p) => {
          const maxOrder = Math.max(0, ...get().tasks.map((t) => t.order));
          const task = makeTask({ order: maxOrder + 1, ...p });
          set((s) => ({ tasks: [...s.tasks, task] }));
          return task.id;
        },
        updateTask: patchTask,
        deleteTask: (id) => {
          const undo = snapshot();
          set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id), selectedId: s.selectedId === id ? null : s.selectedId }));
          get().toast('Task deleted', undo);
        },
        toggleComplete: (id) => {
          const t = get().tasks.find((x) => x.id === id);
          if (!t) return;
          if (t.status === 'done') {
            reopen(t);
            return;
          }
          const undo = snapshot();
          const now = Date.now();
          const completion: Completion = { taskId: id, title: t.title, at: now };
          if (t.recurrence) {
            const next = nextOccurrence(t.due ?? todayStr(), t.recurrence);
            set((s) => ({
              tasks: s.tasks.map((x) => x.id === id
                ? { ...x, due: next, status: 'todo', progress: 0, subtasks: x.subtasks.map((st) => ({ ...st, done: false })) }
                : x),
              completions: [...s.completions, completion],
            }));
            get().toast(`Done! Next one: ${friendlyDate(next)}`, undo);
          } else {
            set((s) => ({
              tasks: s.tasks.map((x) => (x.id === id ? { ...x, status: 'done', progress: 100, completedAt: now } : x)),
              completions: [...s.completions, completion],
            }));
            get().toast('Task completed 🎉', undo);
          }
        },
        setStatus: (id, status) => {
          const t = get().tasks.find((x) => x.id === id);
          if (!t || t.status === status) return;
          if (status === 'done') return get().toggleComplete(id);
          const progress = status === 'todo' ? 0 : t.progress > 0 && t.progress < 100 ? t.progress : 50;
          if (t.status === 'done') reopen(t, status, progress);
          else patchTask(id, { status, progress });
        },
        commitProgress: (id, progress) => {
          const t = get().tasks.find((x) => x.id === id);
          if (!t) return;
          if (progress >= 100) {
            if (t.status !== 'done') get().toggleComplete(id);
          } else if (t.status === 'done') reopen(t, progress > 0 ? 'in_progress' : 'todo', progress);
          else patchTask(id, { progress, status: progress > 0 ? 'in_progress' : 'todo' });
        },
        setOrder: (ids) => {
          const pos = new Map(ids.map((id, i) => [id, i]));
          set((s) => ({ tasks: s.tasks.map((t) => (pos.has(t.id) ? { ...t, order: pos.get(t.id)! } : t)) }));
        },
        clearCompleted: () => {
          const undo = snapshot();
          const n = get().tasks.filter((t) => t.status === 'done').length;
          set((s) => ({ tasks: s.tasks.filter((t) => t.status !== 'done') }));
          get().toast(`Cleared ${n} completed task${n === 1 ? '' : 's'}`, undo);
        },
        addSubtask: (taskId, title) =>
          set((s) => ({ tasks: s.tasks.map((t) => t.id === taskId ? { ...t, subtasks: [...t.subtasks, { id: uid(), title, done: false }] } : t) })),
        updateSubtask: (taskId, subId, patch) =>
          set((s) => ({ tasks: s.tasks.map((t) => t.id === taskId
            ? { ...t, subtasks: t.subtasks.map((st) => (st.id === subId ? { ...st, ...patch } : st)) } : t) })),
        deleteSubtask: (taskId, subId) =>
          set((s) => ({ tasks: s.tasks.map((t) => t.id === taskId ? { ...t, subtasks: t.subtasks.filter((st) => st.id !== subId) } : t) })),

        addList: (name) => {
          const id = uid();
          const color = LIST_COLORS[get().lists.length % LIST_COLORS.length];
          set((s) => ({ lists: [...s.lists, { id, name, color, sections: [] }] }));
          return id;
        },
        updateList: (id, patch) => set((s) => ({ lists: s.lists.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),
        deleteList: (id) => {
          const undo = snapshot();
          const name = get().lists.find((l) => l.id === id)?.name ?? 'List';
          set((s) => ({
            lists: s.lists.filter((l) => l.id !== id),
            tasks: s.tasks.filter((t) => t.listId !== id),
            view: s.view === `list:${id}` ? 'inbox' : s.view,
          }));
          get().toast(`Deleted “${name}”`, undo);
        },
        reorderLists: (ids) =>
          set((s) => ({ lists: ids.map((id) => s.lists.find((l) => l.id === id)).filter((l): l is TaskList => !!l) })),
        addSection: (listId, name) =>
          set((s) => ({ lists: s.lists.map((l) => l.id === listId ? { ...l, sections: [...l.sections, { id: uid(), name }] } : l) })),
        renameSection: (listId, sectionId, name) =>
          set((s) => ({ lists: s.lists.map((l) => l.id === listId
            ? { ...l, sections: l.sections.map((sec) => (sec.id === sectionId ? { ...sec, name } : sec)) } : l) })),
        deleteSection: (listId, sectionId) => {
          const undo = snapshot();
          set((s) => ({
            lists: s.lists.map((l) => l.id === listId ? { ...l, sections: l.sections.filter((sec) => sec.id !== sectionId) } : l),
            tasks: s.tasks.map((t) => (t.sectionId === sectionId ? { ...t, sectionId: null } : t)),
          }));
          get().toast('Section deleted — its tasks were kept', undo);
        },

        markNotified: (key) => set((s) => ({ notified: [...s.notified.slice(-499), key] })),
        replaceData: (d) =>
          set({
            tasks: d.tasks.map((t) => makeTask(t)),
            lists: d.lists.map((l) => ({ ...l, sections: l.sections ?? [] })),
            completions: d.completions,
            selectedId: null,
          }),
        importRows: (rows) => {
          const lists = [...get().lists];
          const listIdFor = (name?: string) => {
            if (!name || name.toLowerCase() === 'inbox') return INBOX_ID;
            let l = lists.find((x) => x.name.toLowerCase() === name.toLowerCase());
            if (!l) {
              l = { id: uid(), name, color: LIST_COLORS[lists.length % LIST_COLORS.length], sections: [] };
              lists.push(l);
            }
            return l.id;
          };
          const base = Math.max(0, ...get().tasks.map((t) => t.order)) + 1;
          const now = Date.now();
          const tasks = rows.map(({ listName, ...r }, i) =>
            makeTask({ ...r, listId: listIdFor(listName), order: base + i, completedAt: r.status === 'done' ? now : null }));
          const completions = tasks.filter((t) => t.status === 'done').map((t) => ({ taskId: t.id, title: t.title, at: now }));
          set((s) => ({ lists, tasks: [...s.tasks, ...tasks], completions: [...s.completions, ...completions] }));
          return tasks.length;
        },
        startFocus: (taskId) => set({ focus: { taskId, mode: 'focus', endsAt: Date.now() + FOCUS_MS, remaining: FOCUS_MS } }),
        setFocus: (focus) => set({ focus }),
        addFocusMinutes: (taskId, minutes) =>
          set((s) => ({ tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, focusMinutes: t.focusMinutes + minutes } : t)) })),

        setDailyCapacity: (dailyCapacity) => set({ dailyCapacity }),
        acceptMoves: (moves) => {
          if (!moves.length) return;
          const undo = snapshot();
          for (const m of moves) patchTask(m.id, { due: m.to });
          get().toast(
            moves.length === 1 ? `Moved to ${friendlyDate(moves[0].to)}` : `Moved ${moves.length} tasks to lighter days`,
            undo
          );
        },
        keepTask: (id) => {
          const k = keptToday();
          set({ recKept: { ...k, ids: [...k.ids, id] } });
        },
        keepPlan: () => {
          set({ recKept: { ...keptToday(), all: true } });
          get().toast('Keeping your plan for today 👍');
        },
        resetKept: () => set({ recKept: { date: todayStr(), ids: [], all: false } }),
      };
    },
    {
      name: 'todo-app-v2',
      version: 2,
      storage: createJSONStorage(() => localStorageAdapter),
      partialize: (s) => ({
        tasks: s.tasks, lists: s.lists, completions: s.completions, notified: s.notified,
        theme: s.theme, layout: s.layout, sort: s.sort, filters: s.filters, view: s.view === 'search' ? 'today' : s.view,
        myDayDismissed: s.myDayDismissed, dailyCapacity: s.dailyCapacity, recKept: s.recKept,
      }),
      // v1 → v2: tasks gained `shiftCount`
      migrate: (persisted, version) => {
        const s = persisted as Partial<State>;
        if (version < 2 && Array.isArray(s.tasks)) s.tasks = s.tasks.map((t) => ({ ...t, shiftCount: t.shiftCount ?? 0 }));
        return s as State;
      },
    }
  )
);

/** Access actions/state outside of render (event handlers). */
export const act = () => useStore.getState();
