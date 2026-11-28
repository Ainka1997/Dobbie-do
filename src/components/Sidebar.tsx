import { useMemo, useRef, useState } from 'react';
import type { MutableRefObject, ReactNode } from 'react';
import { DndContext, closestCenter } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  BarChart3, CalendarDays, CalendarRange, CheckCircle2, Download, GripVertical, Inbox, Keyboard,
  Monitor, Moon, MoreHorizontal, Plus, Sun, Tag, Upload, X,
} from 'lucide-react';
import { act, useStore } from '../store';
import type { Theme } from '../store';
import type { TaskList, ViewId } from '../types';
import { INBOX_ID, LIST_COLORS } from '../constants';
import { isOverdue, todayStr } from '../lib/dates';
import { allLabels } from '../lib/view';
import { download, parseJSON, rowsFromCSV, toCSV, toJSON } from '../lib/io';
import { useMediaQuery } from '../hooks';
import { IconButton, Segmented, useDndSensors, usePopover } from './ui';

export default function Sidebar() {
  const open = useStore((s) => s.sidebarOpen);
  const isDesktop = useMediaQuery('(min-width: 768px)');
  if (!open) return null;
  if (isDesktop)
    return (
      <aside aria-label="Navigation" className="flex w-64 shrink-0 flex-col border-r border-line bg-surface">
        <SidebarContent onNavigate={() => {}} />
      </aside>
    );
  const close = () => act().toggleSidebar(false);
  return (
    <div className="fixed inset-0 z-40">
      <div className="absolute inset-0 bg-black/45 anim-fade" onClick={close} aria-hidden />
      <aside aria-label="Navigation" className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface shadow-xl anim-slide-in">
        <SidebarContent onNavigate={close} />
      </aside>
    </div>
  );
}

function NavItem({ view, icon, label, count, danger, onNavigate, children }: {
  view: ViewId; icon: ReactNode; label: string; count?: number; danger?: boolean; onNavigate: () => void; children?: ReactNode;
}) {
  const active = useStore((s) => s.view === view);
  return (
    <div className={`group flex items-center rounded-lg ${active ? 'bg-accent/10 text-accent' : 'hover:bg-surface-2'}`}>
      {children}
      <button
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={() => { act().setView(view); onNavigate(); }}
        className="flex min-w-0 flex-1 items-center gap-3 px-2.5 py-1.5 text-left text-sm"
      >
        <span className={active ? '' : 'text-muted'} aria-hidden>{icon}</span>
        <span className="flex-1 truncate font-medium">{label}</span>
        {!!count && <span className={`text-xs tabular-nums ${danger ? 'font-semibold text-danger' : 'text-muted'}`}>{count}</span>}
      </button>
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate: () => void }) {
  const tasks = useStore((s) => s.tasks);
  const lists = useStore((s) => s.lists);
  const theme = useStore((s) => s.theme);
  const sensors = useDndSensors();
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const counts = useMemo(() => {
    const today = todayStr();
    const open = tasks.filter((t) => t.status !== 'done');
    const byList = new Map<string, number>();
    for (const t of open) byList.set(t.listId, (byList.get(t.listId) ?? 0) + 1);
    return {
      inbox: byList.get(INBOX_ID) ?? 0,
      today: open.filter((t) => t.due && t.due <= today).length,
      overdue: open.filter(isOverdue).length,
      upcoming: open.filter((t) => t.due && t.due > today).length,
      byList,
    };
  }, [tasks]);
  const labels = useMemo(() => allLabels(tasks.filter((t) => t.status !== 'done')), [tasks]);

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const ids = lists.map((l) => l.id);
    act().reorderLists(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
  };

  const onImport = async (file: File) => {
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.csv')) {
        const n = act().importRows(rowsFromCSV(text));
        act().toast(`Imported ${n} task${n === 1 ? '' : 's'}`);
      } else {
        const data = parseJSON(text);
        if (!window.confirm(`Replace all current tasks with the ${data.tasks.length} tasks in “${file.name}”?`)) return;
        act().replaceData(data);
        act().toast('Backup restored');
      }
    } catch (err) {
      act().toast(`Import failed: ${err instanceof Error ? err.message : 'unreadable file'}`);
    }
  };

  const stamp = new Date().toISOString().slice(0, 10);

  return (
    <>
      <div className="flex h-14 items-center gap-2 px-4">
        <img src="/icons/icon.svg" alt="" className="size-7" />
        <span className="flex-1 text-base font-bold tracking-tight">Tasks</span>
        <IconButton label="Close sidebar" className="md:hidden" onClick={() => act().toggleSidebar(false)}><X size={18} /></IconButton>
      </div>

      <nav aria-label="Views" className="flex-1 overflow-y-auto px-2 pb-4">
        <div className="space-y-0.5">
          <NavItem view="inbox" icon={<Inbox size={18} />} label="Inbox" count={counts.inbox} onNavigate={onNavigate} />
          <NavItem view="today" icon={<CalendarDays size={18} />} label="Today" count={counts.today} danger={counts.overdue > 0} onNavigate={onNavigate} />
          <NavItem view="upcoming" icon={<CalendarRange size={18} />} label="Upcoming" count={counts.upcoming} onNavigate={onNavigate} />
          <NavItem view="completed" icon={<CheckCircle2 size={18} />} label="Completed" onNavigate={onNavigate} />
          <NavItem view="stats" icon={<BarChart3 size={18} />} label="Productivity" onNavigate={onNavigate} />
        </div>

        <div className="mb-1 mt-6 flex items-center px-2.5">
          <h2 className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted">My lists</h2>
          <IconButton label="Add list" className="size-7" onClick={() => setAdding(true)}><Plus size={16} /></IconButton>
        </div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={lists.map((l) => l.id)} strategy={verticalListSortingStrategy}>
            <ul className="space-y-0.5">
              {lists.map((l) => (
                <SortableListItem key={l.id} list={l} count={counts.byList.get(l.id) ?? 0} onNavigate={onNavigate} />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
        {adding && (
          <form
            className="mt-1 px-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (newName.trim()) {
                const id = act().addList(newName.trim());
                act().setView(`list:${id}`);
                onNavigate();
              }
              setNewName('');
              setAdding(false);
            }}
          >
            <input autoFocus aria-label="New list name" placeholder="List name" className="field" value={newName}
              onChange={(e) => setNewName(e.target.value)} onBlur={() => !newName && setAdding(false)}
              onKeyDown={(e) => e.key === 'Escape' && setAdding(false)} />
          </form>
        )}

        {labels.length > 0 && (
          <>
            <h2 className="mb-1 mt-6 px-2.5 text-xs font-semibold uppercase tracking-wide text-muted">Labels</h2>
            <ul className="space-y-0.5">
              {labels.map((l) => (
                <li key={l}>
                  <NavItem view={`label:${l}`} icon={<Tag size={16} />} label={l} onNavigate={onNavigate}
                    count={tasks.filter((t) => t.status !== 'done' && t.labels.includes(l)).length} />
                </li>
              ))}
            </ul>
          </>
        )}
      </nav>

      <div className="space-y-2 border-t border-line p-3">
        <Segmented<Theme>
          label="Theme"
          size="sm"
          value={theme}
          onChange={(t) => act().setTheme(t)}
          options={[
            { value: 'system', label: 'System', icon: <Monitor size={14} /> },
            { value: 'light', label: 'Light', icon: <Sun size={14} /> },
            { value: 'dark', label: 'Dark', icon: <Moon size={14} /> },
          ]}
        />
        <div className="flex items-center gap-1">
          <IconButton label="Export backup (JSON)" onClick={() => {
            const s = act();
            download(`tasks-${stamp}.json`, toJSON(s.tasks, s.lists, s.completions), 'application/json');
          }}><Download size={17} /></IconButton>
          <button type="button" className="rounded-lg px-2 py-1.5 text-xs font-medium text-muted hover:bg-surface-2 hover:text-fg"
            onClick={() => { const s = act(); download(`tasks-${stamp}.csv`, toCSV(s.tasks, s.lists), 'text/csv'); }}>
            CSV
          </button>
          <IconButton label="Import JSON backup or CSV" onClick={() => fileRef.current?.click()}><Upload size={17} /></IconButton>
          <input ref={fileRef} type="file" accept=".json,.csv,application/json,text/csv" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ''; }} />
          <IconButton label="Keyboard shortcuts (?)" className="ml-auto" onClick={() => act().setHelp(true)}><Keyboard size={17} /></IconButton>
        </div>
      </div>
    </>
  );
}

function SortableListItem({ list, count, onNavigate }: { list: TaskList; count: number; onNavigate: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: list.id });
  const menu = usePopover<HTMLLIElement>();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(list.name);
  const save = () => {
    if (name.trim()) act().updateList(list.id, { name: name.trim() });
    else setName(list.name);
    setRenaming(false);
  };

  return (
    <li
      ref={(el) => { setNodeRef(el); (menu.ref as MutableRefObject<HTMLLIElement | null>).current = el; }}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`group/li relative ${isDragging ? 'z-10 rounded-lg bg-surface shadow-lg' : ''}`}
    >
      {renaming ? (
        <input autoFocus aria-label="List name" className="field" value={name} onChange={(e) => setName(e.target.value)}
          onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { setName(list.name); setRenaming(false); } }} />
      ) : (
        <NavItem
          view={`list:${list.id}`}
          icon={<span className="block size-2.5 rounded-full" style={{ background: list.color }} />}
          label={list.name}
          count={count}
          onNavigate={onNavigate}
        >
          <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} aria-label={`Reorder ${list.name}`}
            className="-mr-2 cursor-grab touch-none pl-1 text-muted opacity-40 focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100">
            <GripVertical size={14} />
          </button>
        </NavItem>
      )}
      {!renaming && (
        <IconButton label={`Options for ${list.name}`} className={`absolute right-1 top-0.5 size-7 bg-surface-2 focus-visible:opacity-100 group-hover/li:opacity-100 ${menu.open ? 'opacity-100' : 'opacity-0'}`}
          onClick={() => menu.setOpen(!menu.open)}>
          <MoreHorizontal size={16} />
        </IconButton>
      )}
      {menu.open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-52 rounded-xl border border-line bg-surface p-2 shadow-lg anim-pop-in">
          <button className="w-full rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-surface-2"
            onClick={() => { menu.setOpen(false); setRenaming(true); }}>Rename</button>
          <div className="px-2.5 py-2">
            <div className="mb-1.5 text-xs text-muted">Colour</div>
            <div className="grid grid-cols-9 gap-1" role="radiogroup" aria-label="List colour">
              {LIST_COLORS.map((c) => (
                <button key={c} type="button" role="radio" aria-checked={list.color === c} aria-label={c}
                  onClick={() => act().updateList(list.id, { color: c })}
                  className={`size-4 rounded-full ${list.color === c ? 'ring-2 ring-fg ring-offset-2 ring-offset-surface' : ''}`}
                  style={{ background: c }} />
              ))}
            </div>
          </div>
          <button className="w-full rounded-lg px-2.5 py-1.5 text-left text-sm text-danger hover:bg-surface-2"
            onClick={() => { menu.setOpen(false); act().deleteList(list.id); }}>
            Delete list
          </button>
        </div>
      )}
    </li>
  );
}
