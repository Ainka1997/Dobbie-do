import { useMemo, useState } from 'react';
import { act, useStore } from '../store';
import type { Status, Task } from '../types';
import { applyFilters, defaultsForView, inScope, sortTasks } from '../lib/view';
import { TaskCheck, TaskMeta } from './TaskRow';
import { AddTaskButton } from './ui';

const COLUMNS: { status: Status; title: string; dot: string }[] = [
  { status: 'todo', title: 'To Do', dot: 'bg-muted' },
  { status: 'in_progress', title: 'In Progress', dot: 'bg-warn' },
  { status: 'done', title: 'Done', dot: 'bg-success' },
];

export default function BoardView() {
  const tasks = useStore((s) => s.tasks);
  const view = useStore((s) => s.view);
  const search = useStore((s) => s.search);
  const sort = useStore((s) => s.sort);
  const filters = useStore((s) => s.filters);
  const [over, setOver] = useState<Status | null>(null);

  const scoped = useMemo(
    () => sortTasks(applyFilters(tasks.filter((t) => inScope(t, view, search)), filters), sort),
    [tasks, view, search, filters, sort]
  );

  return (
    <div className="flex h-full snap-x snap-mandatory gap-3 overflow-x-auto p-3 md:gap-4 md:p-6">
      {COLUMNS.map((c) => {
        let items = scoped.filter((t) => t.status === c.status);
        if (c.status === 'done') items = [...items].sort((a, b) => (b.completedAt ?? 0) - (a.completedAt ?? 0)).slice(0, 30);
        return (
          <section
            key={c.status}
            aria-label={`${c.title}, ${items.length} tasks`}
            className={`flex w-[82vw] shrink-0 snap-start flex-col rounded-2xl border bg-surface-2/60 sm:w-80 md:w-auto md:min-w-64 md:flex-1 ${
              over === c.status ? 'border-accent' : 'border-transparent'}`}
            onDragOver={(e) => { e.preventDefault(); setOver(c.status); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
            onDrop={(e) => {
              e.preventDefault();
              setOver(null);
              const id = e.dataTransfer.getData('text/task-id');
              if (id) act().setStatus(id, c.status);
            }}
          >
            <header className="flex items-center gap-2 px-4 pb-2 pt-3">
              <span className={`size-2 rounded-full ${c.dot}`} aria-hidden />
              <h2 className="text-sm font-semibold">{c.title}</h2>
              <span className="text-xs text-muted">{items.length}</span>
            </header>
            <ul className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
              {items.map((t) => <li key={t.id}><BoardCard task={t} /></li>)}
              {!items.length && <li className="px-2 py-6 text-center text-xs text-muted">Drop tasks here</li>}
            </ul>
            {c.status === 'todo' && view !== 'completed' && (
              <div className="px-2 pb-2"><AddTaskButton defaults={defaultsForView(view)} /></div>
            )}
          </section>
        );
      })}
    </div>
  );
}

function BoardCard({ task }: { task: Task }) {
  const selected = useStore((s) => s.selectedId === task.id);
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/task-id', task.id);
        e.dataTransfer.setData('text/plain', task.title);
        e.dataTransfer.effectAllowed = 'move';
      }}
      onClick={() => act().select(task.id)}
      className={`anim-in cursor-grab rounded-xl border bg-surface p-3 shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing ${
        selected ? 'border-accent' : 'border-line'}`}
    >
      <div className="flex items-start gap-2.5">
        <TaskCheck task={task} onToggle={() => act().toggleComplete(task.id)} size={18} />
        <button
          type="button"
          data-task-row
          onClick={(e) => { e.stopPropagation(); act().select(task.id); }}
          className={`min-w-0 flex-1 break-words text-left text-sm ${task.status === 'done' ? 'text-muted line-through' : ''}`}
        >
          {task.title || 'Untitled task'}
        </button>
      </div>
      <TaskMeta task={task} />
      {task.status === 'in_progress' && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={task.progress}
          aria-valuemin={0} aria-valuemax={100} aria-label="Progress">
          <div className="h-full rounded-full bg-warn transition-[width]" style={{ width: `${task.progress}%` }} />
        </div>
      )}
    </div>
  );
}
