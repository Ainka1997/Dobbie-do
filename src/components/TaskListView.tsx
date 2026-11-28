import { useMemo, useState } from 'react';
import { DndContext, closestCenter, useDroppable } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { format } from 'date-fns';
import { CheckCircle2, MoreHorizontal, Plus, Repeat, Sparkles, X } from 'lucide-react';
import { act, useStore } from '../store';
import type { Section, Task, ViewId } from '../types';
import { addDaysStr, fromStr, friendlyDate, toStr, todayStr } from '../lib/dates';
import { applyFilters, defaultsForView, inScope, sortTasks } from '../lib/view';
import TaskRow from './TaskRow';
import { AddTaskButton, IconButton, useDndSensors, usePopover } from './ui';
import SmartPlan, { useTodayPlan } from './SmartPlan';

interface Group {
  id: string;
  title?: string;
  tone?: 'danger';
  tasks: Task[];
  /** Fields applied to a task dropped into this group; null = can't drop here. */
  patch: Partial<Task> | null;
  addDefaults?: Partial<Task>;
  section?: Section;
}

export default function TaskListView() {
  const view = useStore((s) => s.view);
  if (view === 'completed') return <CompletedView />;
  return <ActiveList view={view} />;
}

function ActiveList({ view }: { view: ViewId }) {
  const tasks = useStore((s) => s.tasks);
  const lists = useStore((s) => s.lists);
  const search = useStore((s) => s.search);
  const sort = useStore((s) => s.sort);
  const filters = useStore((s) => s.filters);
  const sensors = useDndSensors();
  const listId = view.startsWith('list:') ? view.slice(5) : null;
  const list = lists.find((l) => l.id === listId);

  const groups = useMemo<Group[]>(() => {
    const today = todayStr();
    const scoped = applyFilters(
      tasks.filter((t) => inScope(t, view, search) && (view === 'search' || t.status !== 'done')),
      filters
    );
    const sorted = sortTasks(scoped, sort);

    if (view === 'today') {
      const overdue = sorted.filter((t) => t.due! < today);
      const now = sorted.filter((t) => t.due === today);
      return [
        ...(overdue.length ? [{ id: 'overdue', title: 'Overdue', tone: 'danger' as const, tasks: overdue, patch: null }] : []),
        { id: 'today', title: overdue.length ? `Today · ${format(new Date(), 'EEE d MMM')}` : undefined, tasks: now, patch: { due: today } },
      ];
    }
    if (view === 'upcoming') {
      const days = [...new Set(sorted.map((t) => t.due!))].sort();
      return days.map((d) => ({
        id: d,
        title: `${friendlyDate(d)} · ${format(fromStr(d), 'EEE d MMM')}`,
        tasks: sorted.filter((t) => t.due === d),
        patch: { due: d },
        addDefaults: { due: d },
      }));
    }
    if (list) {
      const ids = new Set(list.sections.map((s) => s.id));
      return [
        { id: 'none', tasks: sorted.filter((t) => !t.sectionId || !ids.has(t.sectionId)), patch: { sectionId: null },
          addDefaults: { listId: list.id } },
        ...list.sections.map((sec) => ({
          id: sec.id, title: sec.name, section: sec, tasks: sorted.filter((t) => t.sectionId === sec.id),
          patch: { sectionId: sec.id }, addDefaults: { listId: list.id, sectionId: sec.id },
        })),
      ];
    }
    return [{ id: 'all', tasks: sorted, patch: {} }];
  }, [tasks, view, search, sort, filters, list]);

  const total = groups.reduce((n, g) => n + g.tasks.length, 0);
  const dnd = sort === 'manual' && view !== 'search';
  const showList = !listId;

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const activeId = String(active.id);
    const overId = String(over.id);
    const flat = groups.flatMap((g) => g.tasks.map((t) => t.id));
    const groupOf = (id: string) =>
      id.startsWith('group:') ? groups.find((g) => `group:${g.id}` === id) : groups.find((g) => g.tasks.some((t) => t.id === id));
    const from = groupOf(activeId);
    const to = groupOf(overId);
    if (!from || !to) return;

    let ids: string[];
    if (overId.startsWith('group:')) {
      ids = flat.filter((id) => id !== activeId);
      const before = groups.slice(0, groups.indexOf(to) + 1).flatMap((g) => g.tasks.map((t) => t.id)).filter((id) => id !== activeId);
      ids.splice(before.length, 0, activeId);
    } else {
      ids = arrayMove(flat, flat.indexOf(activeId), flat.indexOf(overId));
    }
    act().setOrder(ids);
    if (from !== to && to.patch) act().updateTask(activeId, to.patch);
  };

  const hasSections = !!list?.sections.length;

  return (
    <div className="mx-auto max-w-3xl px-3 py-4 md:px-6">
      {view === 'today' && (
        <>
          <SmartPlan />
          <MyDay />
        </>
      )}
      {total === 0 && !hasSections ? (
        <>
          <EmptyState view={view} search={search} />
          {view !== 'search' && <AddTaskButton defaults={defaultsForView(view)} />}
        </>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          {groups.map((g) => (
            <GroupBlock key={g.id} group={g} dnd={dnd} showList={showList} showDate={view !== 'upcoming'} listId={listId} />
          ))}
          {!list && view !== 'search' && view !== 'upcoming' && <AddTaskButton defaults={defaultsForView(view)} />}
        </DndContext>
      )}
      {list && <AddSection listId={list.id} />}
    </div>
  );
}

function GroupBlock({ group, dnd, showList, showDate, listId }: {
  group: Group; dnd: boolean; showList: boolean; showDate: boolean; listId: string | null;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `group:${group.id}`, disabled: !dnd || !group.patch });
  return (
    <section className="mb-5" aria-label={group.title ?? 'Tasks'}>
      {group.title && (
        <div className="mb-1 flex items-center gap-2 border-b border-line pb-1.5">
          {group.section && listId ? (
            <SectionTitle listId={listId} section={group.section} count={group.tasks.length} />
          ) : (
            <h2 className={`text-sm font-semibold ${group.tone === 'danger' ? 'text-danger' : ''}`}>
              {group.title} <span className="ml-1 font-normal text-muted">{group.tasks.length}</span>
            </h2>
          )}
          {group.tone === 'danger' && (
            <button
              type="button"
              className="ml-auto text-xs font-medium text-accent hover:underline"
              onClick={() => group.tasks.forEach((t) => act().updateTask(t.id, { due: todayStr() }))}
            >
              Move all to today
            </button>
          )}
        </div>
      )}
      <SortableContext items={group.tasks.map((t) => t.id)} strategy={verticalListSortingStrategy} disabled={!dnd}>
        <ul ref={setNodeRef} className={`min-h-1 space-y-0.5 rounded-xl transition-colors ${isOver ? 'bg-accent/5' : ''}`}>
          {group.tasks.map((t) => (
            <SortableTaskRow key={t.id} task={t} dnd={dnd} showList={showList} showDate={showDate} />
          ))}
        </ul>
      </SortableContext>
      {group.addDefaults && <AddTaskButton defaults={group.addDefaults} />}
    </section>
  );
}

function SortableTaskRow({ task, dnd, showList, showDate }: { task: Task; dnd: boolean; showList: boolean; showDate: boolean }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id, disabled: !dnd });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? 'relative z-10 rounded-xl opacity-90 shadow-lg' : ''}
    >
      <TaskRow
        task={task}
        showList={showList}
        showDate={showDate}
        animateOut={task.status !== 'done'}
        handle={dnd ? { setRef: setActivatorNodeRef, attributes, listeners } : undefined}
      />
    </li>
  );
}

function SectionTitle({ listId, section, count }: { listId: string; section: Section; count: number }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(section.name);
  const menu = usePopover();
  const save = () => {
    const v = name.trim();
    if (v) act().renameSection(listId, section.id, v);
    else setName(section.name);
    setEditing(false);
  };
  if (editing)
    return (
      <input
        autoFocus
        aria-label="Section name"
        className="field max-w-xs py-1 text-sm font-semibold"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') { setName(section.name); setEditing(false); }
        }}
      />
    );
  return (
    <>
      <h2 className="text-sm font-semibold" onDoubleClick={() => setEditing(true)}>
        {section.name} <span className="ml-1 font-normal text-muted">{count}</span>
      </h2>
      <div ref={menu.ref} className="relative ml-auto">
        <IconButton label={`Section options for ${section.name}`} className="size-7" onClick={() => menu.setOpen(!menu.open)}>
          <MoreHorizontal size={16} />
        </IconButton>
        {menu.open && (
          <div className="absolute right-0 top-full z-20 mt-1 w-40 rounded-xl border border-line bg-surface p-1 shadow-lg anim-pop-in">
            <button className="w-full rounded-lg px-3 py-1.5 text-left text-sm hover:bg-surface-2" onClick={() => { menu.setOpen(false); setEditing(true); }}>
              Rename
            </button>
            <button className="w-full rounded-lg px-3 py-1.5 text-left text-sm text-danger hover:bg-surface-2" onClick={() => act().deleteSection(listId, section.id)}>
              Delete section
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function AddSection({ listId }: { listId: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-2 flex items-center gap-2 px-2 py-2 text-sm text-muted hover:text-accent">
        <Plus size={16} /> Add section
      </button>
    );
  return (
    <form
      className="mt-2 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) act().addSection(listId, name.trim());
        setName('');
        setOpen(false);
      }}
    >
      <input autoFocus aria-label="New section name" placeholder="Section name" className="field" value={name}
        onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)} />
      <button className="rounded-lg bg-accent px-3 text-sm font-semibold text-accent-fg">Add</button>
    </form>
  );
}

/** "My Day" planning: suggests tasks worth pulling into today. */
function MyDay() {
  const tasks = useStore((s) => s.tasks);
  const dismissed = useStore((s) => s.myDayDismissed);
  const { plan } = useTodayPlan();
  const today = todayStr();
  const suggestions = useMemo(() => {
    const soon = addDaysStr(3);
    return tasks
      .filter((t) => t.status !== 'done' && (!t.due || t.due > today))
      .map((t) => {
        const reason =
          t.status === 'in_progress' ? `In progress · ${t.progress}%` :
          t.due && t.due <= soon ? `Due ${friendlyDate(t.due).toLowerCase()}` :
          !t.due && t.priority <= 2 ? `Priority ${t.priority}, no date` : null;
        return { t, reason };
      })
      .filter((x): x is { t: Task; reason: string } => !!x.reason)
      .sort((a, b) => a.t.priority - b.t.priority || (a.t.due ?? '9').localeCompare(b.t.due ?? '9'))
      .slice(0, 5);
  }, [tasks, today]);

  // only offer to pull work in when today still has room
  if (dismissed === today || !suggestions.length || plan.spare < 1) return null;
  return (
    <section aria-label="Plan your day" className="mb-6 rounded-2xl border border-line bg-surface p-4">
      <div className="mb-2 flex items-start gap-2">
        <Sparkles size={18} className="mt-0.5 text-accent" aria-hidden />
        <div className="flex-1">
          <h2 className="text-sm font-semibold">Plan your day</h2>
          <p className="text-xs text-muted">
            You have room for about {plan.spare} more today — here are some candidates.
          </p>
        </div>
        <IconButton label="Dismiss suggestions for today" className="size-7" onClick={() => act().dismissMyDay()}>
          <X size={16} />
        </IconButton>
      </div>
      <ul className="divide-y divide-line">
        {suggestions.map(({ t, reason }) => (
          <li key={t.id} className="flex items-center gap-3 py-2">
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => act().select(t.id)}>
              <span className="block truncate text-sm">{t.title}</span>
              <span className="text-xs text-muted">{reason}</span>
            </button>
            <button
              type="button"
              onClick={() => act().updateTask(t.id, { due: today })}
              className="shrink-0 rounded-lg border border-line px-2.5 py-1 text-xs font-medium hover:border-accent hover:text-accent"
            >
              + Today
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const EMPTY: Record<string, [string, string]> = {
  today: ['🎉', 'All clear! Enjoy your day.'],
  inbox: ['✨', 'Inbox zero. Nice work.'],
  upcoming: ['🗓️', 'Nothing scheduled ahead. Add a date to a task to see it here.'],
  list: ['📝', 'This list is empty. Add a task to get started.'],
  label: ['🏷️', 'No open tasks with this label.'],
};

function EmptyState({ view, search }: { view: ViewId; search: string }) {
  const filters = useStore((s) => s.filters);
  const filtered = filters.priority != null || filters.label != null || filters.date !== 'any';
  const [emoji, text] = view === 'search'
    ? ['🔍', `No tasks match “${search}”.`]
    : filtered ? ['🧹', 'No tasks match the current filters.']
    : EMPTY[view.split(':')[0]] ?? EMPTY.list;
  return (
    <div className="py-14 text-center anim-fade">
      <div className="mb-3 text-5xl" aria-hidden>{emoji}</div>
      <p className="text-muted">{text}</p>
      {filtered && (
        <button className="mt-3 text-sm font-medium text-accent hover:underline"
          onClick={() => act().setFilters({ priority: null, label: null, date: 'any' })}>
          Clear filters
        </button>
      )}
    </div>
  );
}

/** Archive + completion history, grouped by day. */
function CompletedView() {
  const tasks = useStore((s) => s.tasks);
  const completions = useStore((s) => s.completions);
  const byId = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);
  const groups = useMemo(() => {
    const sorted = [...completions].sort((a, b) => b.at - a.at).slice(0, 500);
    const map = new Map<string, typeof sorted>();
    for (const c of sorted) {
      const k = toStr(new Date(c.at));
      map.set(k, [...(map.get(k) ?? []), c]);
    }
    return [...map.entries()];
  }, [completions]);
  const doneCount = tasks.filter((t) => t.status === 'done').length;

  if (!groups.length)
    return (
      <div className="py-14 text-center">
        <div className="mb-3 text-5xl" aria-hidden>🏁</div>
        <p className="text-muted">Completed tasks will show up here.</p>
      </div>
    );

  return (
    <div className="mx-auto max-w-3xl px-3 py-4 md:px-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-muted">{completions.length} completions · {doneCount} archived task{doneCount === 1 ? '' : 's'}</p>
        {doneCount > 0 && (
          <button className="rounded-lg border border-line px-3 py-1.5 text-sm hover:border-danger hover:text-danger" onClick={() => act().clearCompleted()}>
            Clear completed
          </button>
        )}
      </div>
      {groups.map(([day, items]) => (
        <section key={day} className="mb-5" aria-label={friendlyDate(day)}>
          <h2 className="mb-1 border-b border-line pb-1.5 text-sm font-semibold">
            {friendlyDate(day)} <span className="ml-1 font-normal text-muted">{format(fromStr(day), 'EEE d MMM')} · {items.length}</span>
          </h2>
          <ul className="space-y-0.5">
            {items.map((c) => {
              const t = byId.get(c.taskId);
              if (t && t.status === 'done' && t.completedAt === c.at)
                return <li key={`${c.taskId}-${c.at}`}><TaskRow task={t} animateOut={false} /></li>;
              return (
                <li key={`${c.taskId}-${c.at}`} className="flex items-center gap-3 px-2 py-2.5 text-muted">
                  <CheckCircle2 size={20} className="shrink-0 text-success" aria-hidden />
                  <span className="flex-1 truncate line-through">{c.title}</span>
                  {t?.recurrence && <Repeat size={13} aria-label="Recurring" />}
                  <time className="text-xs">{format(new Date(c.at), 'h:mm a')}</time>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
