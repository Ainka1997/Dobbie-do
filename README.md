# Tasks — To-Do & Planner

React + TypeScript + Tailwind CSS v4 + Zustand. Data is stored in the browser (localStorage) and the app is an installable, offline-capable PWA.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server (http://localhost:5173) |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build (service worker / install enabled) |
| `npm run icons` | Regenerate the PNG app icons in `public/icons` |
| `npm run train` | Retrain the reschedule recommender from `data/todo-dataset.csv` |

## Features

- **Tasks**: title, notes, due date + time, priority P1–P4, labels, list + section, subtasks, status (To do / In progress with a % slider / Done), undo for complete & delete
- **Views**: Inbox, Today (with overdue + "Plan your day" suggestions), Upcoming, Completed (archive + history), Productivity stats, lists, labels, search
- **Layouts**: list (drag-and-drop reordering, across sections/dates), board (To Do / In Progress / Done), calendar (month / week, drag to reschedule)
- **Quick add** (`Q` / `Ctrl+K`): `Call mom tomorrow 5pm #personal !p1`, `Standup every weekday 9:30am #work`, `Pay rent every month @bills`
- **Repeats**: daily, weekdays, weekly, monthly, yearly, custom (every N days/weeks/months/years)
- **Reminders**: browser notifications + in-app toast; overdue tasks shown in red
- **Sort & filter**: manual, due date, priority, name, created · filter by priority, label, date
- **Focus mode**: 25/5 Pomodoro timer linked to a task, minutes logged per task
- **Export / import**: JSON backup (full restore) and CSV
- **UX**: light/dark/system theme, collapsible sidebar, detail panel, mobile bottom nav, swipe right to complete / left to delete, keyboard shortcuts (`?`), reduced-motion support

## Smart rescheduling (recommendations)

The Today view shows your workload against your usual pace. When today is over capacity, the app
**suggests** moving specific tasks to lighter days and explains why. It never changes anything on its
own: every suggestion has **Move** / **Keep today**, plus **Apply all** and **Keep my plan**, and
accepted moves can be undone. Quick add shows the same kind of hint when you put a task on a full day.

How it works (`src/lib/recommend/`):

1. **Capacity** — median tasks you completed per active day over the last 4 weeks (default 5 until
   there are 5 active days; you can set it manually from the Today card).
2. **Load** — today's open + overdue tasks; in-progress tasks count only their remaining %.
3. **Who to move** — never Urgent (P1), timed, or daily-repeating tasks. Others are ranked by
   P(rescheduled) + ½·P(finished late), from two logistic-regression models trained on
   `data/todo-dataset.csv` (5,000 historical tasks), blended with how often *you* push back tasks
   of that priority (tracked via `shiftCount`).
4. **Where** — the lightest day within the typical reschedule window for that priority (4–6 days).

Model inputs are priority, repeat type and lead time (created → due). Held-out results:
rescheduled AUC 0.71 (priority alone: 0.54), finished-late AUC 0.94. Category, task wording and
weekday showed no signal in this dataset, so they aren't used. Retrain with `npm run train`.

## Project structure

```
src/
  types.ts            data model (Task, TaskList, Completion, …)
  store/index.ts      Zustand store: all state + actions (undo, recurrence, import…)
  store/storage.ts    persistence adapter — swap for Supabase/Firebase later
  lib/parse.ts        natural-language quick-add parser
  lib/dates.ts        date helpers, recurrence
  lib/view.ts         view scoping, filters, sorting
  lib/io.ts           JSON/CSV export & import
  lib/notify.ts       browser notifications
  hooks.ts            theme, keyboard shortcuts, reminder scheduler
  components/         UI (Sidebar, Header, TaskListView, BoardView, CalendarView, TaskDetail, …)
public/               manifest, service worker, icons
legacy/               the original single-file version
```

## Adding a backend later

All reads/writes go through the Zustand store, and persistence goes through the `StateStorage`
adapter in `src/store/storage.ts`. To sync to Supabase/Firebase, implement that interface (or
replace the `persist` middleware with explicit API calls inside the store actions). The data model
in `src/types.ts` maps directly to `tasks`, `lists` and `completions` tables; add `userId` /
`assigneeId` fields when you introduce accounts and sharing.
