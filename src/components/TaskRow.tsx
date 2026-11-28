import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import type { useSortable } from '@dnd-kit/sortable';
import { Bell, CalendarDays, Check, FileText, GripVertical, ListChecks, Repeat, Tag, Timer, Trash2 } from 'lucide-react';
import { act, useStore } from '../store';
import type { Priority, Task } from '../types';
import { PRIORITY_COLORS, PRIORITY_NAMES } from '../constants';
import { formatTime, friendlyDate, isOverdue, todayStr } from '../lib/dates';

type Sortable = ReturnType<typeof useSortable>;
export interface DragHandle {
  setRef: Sortable['setActivatorNodeRef'];
  attributes: Sortable['attributes'];
  listeners: Sortable['listeners'];
}

/** Round checkbox: ring colour = priority, fill = progress (pie) or done. */
export function TaskCheck({ task, onToggle, size = 20 }: { task: Task; onToggle: () => void; size?: number }) {
  const color = PRIORITY_COLORS[task.priority];
  const done = task.status === 'done';
  const half = task.status === 'in_progress';
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={done ? true : half ? 'mixed' : false}
      aria-label={`${done ? 'Mark not done' : 'Complete'}: ${task.title}${half ? ` (${task.progress}% done)` : ''}`}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      onPointerDown={(e) => e.stopPropagation()}
      className={`group/check relative mt-0.5 grid shrink-0 place-items-center rounded-full border-2 transition-transform hover:scale-110 ${done ? 'anim-check' : ''}`}
      style={{
        width: size, height: size, borderColor: color,
        background: done ? color : half ? `conic-gradient(${color}aa ${task.progress}%, transparent 0)` : `${color}14`,
      }}
    >
      <Check
        size={size - 8}
        strokeWidth={3.5}
        className={done ? 'text-white' : 'opacity-0 transition-opacity group-hover/check:opacity-70'}
        style={done ? undefined : { color }}
      />
    </button>
  );
}

export function TaskMeta({ task, showList = true, showDate = true }: { task: Task; showList?: boolean; showDate?: boolean }) {
  const lists = useStore((s) => s.lists);
  const list = lists.find((l) => l.id === task.listId);
  const overdue = isOverdue(task);
  const subDone = task.subtasks.filter((s) => s.done).length;
  const items: JSX.Element[] = [];

  if (showDate && task.due) {
    const tone = overdue ? 'text-danger font-medium' : task.due === todayStr() ? 'text-success' : 'text-muted';
    items.push(
      <span key="due" className={`inline-flex items-center gap-1 ${tone}`}>
        <CalendarDays size={13} aria-hidden />
        {friendlyDate(task.due)}{task.time && ` ${formatTime(task.time)}`}
        {overdue && <span className="sr-only">(overdue)</span>}
      </span>
    );
  } else if (!showDate && task.time) {
    items.push(<span key="time" className={overdue ? 'text-danger font-medium' : ''}>{formatTime(task.time)}</span>);
  }
  if (task.recurrence) items.push(<Repeat key="rep" size={13} aria-label="Repeats" />);
  if (task.reminder != null && task.time) items.push(<Bell key="rem" size={13} aria-label="Reminder set" />);
  if (task.subtasks.length)
    items.push(<span key="sub" className="inline-flex items-center gap-1"><ListChecks size={13} aria-hidden />{subDone}/{task.subtasks.length}</span>);
  if (task.notes) items.push(<FileText key="notes" size={13} aria-label="Has notes" />);
  if (task.focusMinutes) items.push(<span key="focus" className="inline-flex items-center gap-1"><Timer size={13} aria-hidden />{task.focusMinutes}m</span>);
  for (const l of task.labels)
    items.push(<span key={`l-${l}`} className="inline-flex items-center gap-0.5 text-accent"><Tag size={12} aria-hidden />{l}</span>);

  const listChip = showList && list && (
    <span className="ml-auto inline-flex min-w-0 items-center gap-1.5 truncate">
      {list.name}
      <span className="size-2 shrink-0 rounded-full" style={{ background: list.color }} aria-hidden />
    </span>
  );
  if (!items.length && !listChip) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
      {items}
      {listChip}
    </div>
  );
}

export function ProgressSlider({ task, compact = false }: { task: Task; compact?: boolean }) {
  const commit = (v: number) => act().commitProgress(task.id, v);
  return (
    <div
      className={`flex items-center gap-3 ${compact ? 'mt-1.5' : ''}`}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={task.progress}
        aria-label={`Progress of ${task.title}`}
        aria-valuetext={`${task.progress}%`}
        className="progress-range h-1.5 flex-1 cursor-pointer"
        onChange={(e) => act().updateTask(task.id, { progress: Number(e.target.value) })}
        onPointerUp={(e) => commit(Number(e.currentTarget.value))}
        onKeyUp={(e) => commit(Number(e.currentTarget.value))}
      />
      <output className="w-10 text-right text-xs font-semibold tabular-nums text-warn">{task.progress}%</output>
    </div>
  );
}

interface Props {
  task: Task;
  showList?: boolean;
  showDate?: boolean;
  /** Fade the row out before completing/deleting (for views it then disappears from). */
  animateOut?: boolean;
  handle?: DragHandle;
}

const SWIPE = 90;

export default function TaskRow({ task, showList = true, showDate = true, animateOut = true, handle }: Props) {
  const selected = useStore((s) => s.selectedId === task.id);
  const [leaving, setLeaving] = useState<null | 'complete' | 'delete'>(null);
  const [dx, setDx] = useState(0);
  const swipe = useRef<{ x: number; y: number; active: boolean } | null>(null);
  const justSwiped = useRef(false);
  const done = task.status === 'done';

  const complete = () => {
    if (!done && animateOut && !task.recurrence) {
      setLeaving('complete');
      window.setTimeout(() => act().toggleComplete(task.id), 260);
    } else act().toggleComplete(task.id);
  };
  const remove = () => {
    if (animateOut) {
      setLeaving('delete');
      window.setTimeout(() => act().deleteTask(task.id), 200);
    } else act().deleteTask(task.id);
  };

  // --- swipe gestures (touch only): right = complete, left = delete ---
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') swipe.current = { x: e.clientX, y: e.clientY, active: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = swipe.current;
    if (!s) return;
    const mx = e.clientX - s.x;
    const my = e.clientY - s.y;
    if (!s.active) {
      if (Math.abs(mx) > 12 && Math.abs(mx) > Math.abs(my) * 1.5) {
        s.active = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      } else if (Math.abs(my) > 12) {
        swipe.current = null;
        return;
      }
    }
    if (s.active) setDx(Math.max(-160, Math.min(160, mx)));
  };
  const onPointerEnd = () => {
    const s = swipe.current;
    swipe.current = null;
    if (!s?.active) return;
    justSwiped.current = true;
    if (dx > SWIPE) complete();
    else if (dx < -SWIPE) remove();
    setDx(0);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'x') { e.preventDefault(); complete(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); remove(); }
    else if (['1', '2', '3', '4'].includes(e.key)) {
      e.preventDefault();
      act().updateTask(task.id, { priority: Number(e.key) as Priority });
    } else if (e.key === 'e') { e.preventDefault(); act().select(task.id); }
  };

  const anim = leaving === 'complete' ? 'anim-complete' : leaving === 'delete' ? 'anim-delete' : 'anim-in';

  return (
    <div className={`group relative overflow-hidden rounded-xl ${anim}`}>
      {dx !== 0 && (
        <div
          aria-hidden
          className={`absolute inset-0 flex items-center px-5 text-white ${dx > 0 ? 'justify-start bg-success' : 'justify-end bg-danger'}`}
        >
          {dx > 0 ? <Check size={20} /> : <Trash2 size={20} />}
        </div>
      )}
      <div
        className={`relative flex touch-pan-y items-start gap-3 rounded-xl border px-2 py-2.5 transition-colors ${
          selected ? 'border-accent/40 bg-accent/10' : 'border-transparent bg-bg hover:bg-surface'}`}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined, transition: dx ? 'none' : undefined }}
        onClick={() => {
          if (justSwiped.current) { justSwiped.current = false; return; }
          act().select(task.id);
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={() => { swipe.current = null; setDx(0); }}
      >
        {handle && (
          <button
            type="button"
            ref={handle.setRef}
            {...handle.attributes}
            {...handle.listeners}
            aria-label={`Reorder ${task.title}`}
            onClick={(e) => e.stopPropagation()}
            className="-ml-1 mt-0.5 shrink-0 cursor-grab touch-none text-muted opacity-50 focus-visible:opacity-100 md:opacity-0 md:group-hover:opacity-100"
          >
            <GripVertical size={16} />
          </button>
        )}
        <TaskCheck task={task} onToggle={complete} />
        <div className="min-w-0 flex-1">
          <button
            type="button"
            data-task-row
            onKeyDown={onKeyDown}
            onClick={(e) => { e.stopPropagation(); act().select(task.id); }}
            className={`block w-full text-left text-[15px] leading-snug break-words ${done ? 'text-muted line-through' : ''}`}
            aria-label={`${task.title}, ${PRIORITY_NAMES[task.priority]}${task.due ? `, due ${friendlyDate(task.due)}` : ''}. Press Enter to open.`}
          >
            {task.title || <span className="italic text-muted">Untitled task</span>}
          </button>
          <TaskMeta task={task} showList={showList} showDate={showDate} />
          {task.status === 'in_progress' && <ProgressSlider task={task} compact />}
        </div>
      </div>
    </div>
  );
}
