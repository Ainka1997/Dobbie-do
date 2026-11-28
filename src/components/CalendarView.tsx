import { useMemo, useState } from 'react';
import {
  addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth,
  startOfMonth, startOfWeek,
} from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { act, useStore } from '../store';
import type { Task } from '../types';
import { PRIORITY_COLORS } from '../constants';
import { formatTime, fromStr, friendlyDate, isOverdue, toStr, todayStr } from '../lib/dates';
import { applyFilters, inScope } from '../lib/view';
import TaskRow from './TaskRow';
import { AddTaskButton, IconButton, Segmented } from './ui';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function CalendarView() {
  const tasks = useStore((s) => s.tasks);
  const view = useStore((s) => s.view);
  const search = useStore((s) => s.search);
  const filters = useStore((s) => s.filters);
  const [mode, setMode] = useState<'month' | 'week'>('month');
  const [cursor, setCursor] = useState(() => new Date());
  const [day, setDay] = useState(todayStr);
  const [dropDay, setDropDay] = useState<string | null>(null);
  const today = todayStr();

  // Smart views (Today/Upcoming/Completed) show the whole calendar; lists/labels/search stay scoped.
  const scoped = useMemo(() => {
    const base = ['today', 'upcoming', 'completed'].includes(view) ? tasks : tasks.filter((t) => inScope(t, view, search));
    return applyFilters(base, filters);
  }, [tasks, view, search, filters]);

  const byDay = useMemo(() => {
    const m = new Map<string, Task[]>();
    for (const t of scoped) if (t.due) m.set(t.due, [...(m.get(t.due) ?? []), t]);
    for (const list of m.values())
      list.sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') ||
        (a.time ?? '99').localeCompare(b.time ?? '99') || a.priority - b.priority);
    return m;
  }, [scoped]);
  const undated = scoped.filter((t) => !t.due && t.status !== 'done').length;

  const days = mode === 'month'
    ? eachDayOfInterval({ start: startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }) })
    : eachDayOfInterval({ start: startOfWeek(cursor, { weekStartsOn: 1 }), end: endOfWeek(cursor, { weekStartsOn: 1 }) });
  const move = (n: number) => setCursor((c) => (mode === 'month' ? addMonths(c, n) : addWeeks(c, n)));
  const title = mode === 'month'
    ? format(cursor, 'MMMM yyyy')
    : `${format(days[0], 'd MMM')} – ${format(days[6], 'd MMM yyyy')}`;
  const dayTasks = byDay.get(day) ?? [];
  const limit = mode === 'month' ? 3 : 50;

  return (
    <div className="mx-auto max-w-6xl px-3 py-4 md:px-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-base font-semibold" aria-live="polite">{title}</h2>
        <Segmented size="sm" label="Calendar range" value={mode} onChange={setMode}
          options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }]} />
        <div className="flex items-center">
          <IconButton label={`Previous ${mode}`} onClick={() => move(-1)}><ChevronLeft size={18} /></IconButton>
          <button type="button" className="rounded-lg px-2.5 py-1.5 text-sm font-medium hover:bg-surface-2"
            onClick={() => { setCursor(new Date()); setDay(today); }}>
            Today
          </button>
          <IconButton label={`Next ${mode}`} onClick={() => move(1)}><ChevronRight size={18} /></IconButton>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-line bg-surface" role="grid" aria-label={title}>
        <div className="grid grid-cols-7 border-b border-line bg-surface-2/50" role="row">
          {WEEKDAYS.map((d) => (
            <div key={d} role="columnheader" className="py-2 text-center text-xs font-medium text-muted">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7" role="rowgroup">
          {days.map((d) => {
            const key = toStr(d);
            const list = byDay.get(key) ?? [];
            const isToday = key === today;
            const inMonth = mode === 'week' || isSameMonth(d, cursor);
            const isSel = key === day;
            return (
              <div
                key={key}
                role="gridcell"
                aria-selected={isSel}
                className={`group relative border-b border-r border-line p-1 transition-colors [&:nth-child(7n)]:border-r-0 ${
                  mode === 'week' ? 'min-h-40 sm:min-h-72' : 'min-h-16 sm:min-h-28'} ${
                  dropDay === key ? 'bg-accent/10' : isSel ? 'bg-accent/5' : ''} ${inMonth ? '' : 'bg-surface-2/40'}`}
                onClick={() => setDay(key)}
                onDoubleClick={() => act().openQuickAdd({ due: key })}
                onDragOver={(e) => { e.preventDefault(); setDropDay(key); }}
                onDragLeave={() => setDropDay((v) => (v === key ? null : v))}
                onDrop={(e) => {
                  e.preventDefault();
                  setDropDay(null);
                  const id = e.dataTransfer.getData('text/task-id');
                  if (id) act().updateTask(id, { due: key });
                }}
              >
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setDay(key); }}
                  aria-label={`${format(d, 'EEEE d MMMM')}, ${list.length} task${list.length === 1 ? '' : 's'}`}
                  className={`mb-1 grid size-7 place-items-center rounded-full text-xs font-medium ${
                    isToday ? 'bg-accent text-accent-fg' : inMonth ? '' : 'text-muted'}`}
                >
                  {format(d, 'd')}
                </button>
                {/* phones: dots; larger screens: chips */}
                {list.length > 0 && (
                  <div className="flex flex-wrap gap-0.5 px-1 sm:hidden" aria-hidden>
                    {list.slice(0, 4).map((t) => (
                      <span key={t.id} className="size-1.5 rounded-full" style={{ background: PRIORITY_COLORS[t.priority], opacity: t.status === 'done' ? 0.4 : 1 }} />
                    ))}
                  </div>
                )}
                <ul className="hidden space-y-0.5 sm:block">
                  {list.slice(0, limit).map((t) => <li key={t.id}><CalendarChip task={t} /></li>)}
                  {list.length > limit && (
                    <li>
                      <button type="button" className="px-1.5 text-xs text-muted hover:text-accent"
                        onClick={(e) => { e.stopPropagation(); setCursor(d); setMode('week'); setDay(key); }}>
                        +{list.length - limit} more
                      </button>
                    </li>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-xs text-muted">
        Drag a task onto a day to reschedule · double-click a day to add a task{undated ? ` · ${undated} open task${undated === 1 ? '' : 's'} without a date` : ''}
      </p>

      <section className="mt-6" aria-label={`Tasks for ${friendlyDate(day)}`}>
        <h3 className="mb-1 border-b border-line pb-1.5 text-sm font-semibold">
          {friendlyDate(day)} <span className="ml-1 font-normal text-muted">{format(fromStr(day), 'EEE d MMM')} · {dayTasks.length}</span>
        </h3>
        <ul className="space-y-0.5">
          {dayTasks.map((t) => <li key={t.id}><TaskRow task={t} showDate={false} animateOut={false} /></li>)}
        </ul>
        <AddTaskButton defaults={{ due: day }} />
      </section>
    </div>
  );
}

function CalendarChip({ task }: { task: Task }) {
  const done = task.status === 'done';
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => { e.dataTransfer.setData('text/task-id', task.id); e.dataTransfer.effectAllowed = 'move'; }}
      onClick={(e) => { e.stopPropagation(); act().select(task.id); }}
      title={task.title}
      className={`block w-full truncate rounded-md border-l-[3px] bg-surface-2 px-1.5 py-0.5 text-left text-xs hover:bg-accent/10 ${
        done ? 'text-muted line-through' : isOverdue(task) ? 'text-danger' : ''}`}
      style={{ borderLeftColor: PRIORITY_COLORS[task.priority] }}
    >
      {task.time && <span className="mr-1 tabular-nums text-muted">{formatTime(task.time).replace(':00', '')}</span>}
      {task.title}
    </button>
  );
}
