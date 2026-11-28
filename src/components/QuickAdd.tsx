import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { Bell, CalendarDays, Flag, Folder, Lightbulb, Repeat, Tag } from 'lucide-react';
import { hintForNewTask } from '../lib/recommend';
import { act, useStore } from '../store';
import type { Task } from '../types';
import { INBOX_ID, PRIORITY_COLORS } from '../constants';
import { formatTime, friendlyDate, recurrenceLabel } from '../lib/dates';
import { parseQuickAdd } from '../lib/parse';
import { ensureNotificationPermission } from '../lib/notify';
import { Modal } from './ui';

function Chip({ icon, children, color }: { icon: ReactNode; children: ReactNode; color?: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium anim-pop-in" style={color ? { color } : undefined}>
      {icon}{children}
    </span>
  );
}

export default function QuickAdd() {
  const { open, defaults } = useStore((s) => s.quickAdd);
  const lists = useStore((s) => s.lists);
  const tasks = useStore((s) => s.tasks);
  const completions = useStore((s) => s.completions);
  const manualCapacity = useStore((s) => s.dailyCapacity);
  const [text, setText] = useState('');
  const [keepOpen, setKeepOpen] = useState(false);
  /** Set only if the user accepts the recommended day. */
  const [altDue, setAltDue] = useState<string | null>(null);

  useEffect(() => { if (open) { setText(''); setAltDue(null); } }, [open]);
  const p = useMemo(() => parseQuickAdd(text, lists), [text, lists]);

  const listId = p.listId ?? defaults.listId ?? INBOX_ID;
  const list = lists.find((l) => l.id === listId);
  const plannedDue = p.due ?? defaults.due ?? null;
  useEffect(() => setAltDue(null), [plannedDue]);
  const hint = useMemo(
    () => (p.title
      ? hintForNewTask({ priority: p.priority ?? defaults.priority ?? 4, due: plannedDue, time: p.time, recurrence: p.recurrence },
        tasks, completions, manualCapacity)
      : null),
    [p, defaults.priority, plannedDue, tasks, completions, manualCapacity]
  );
  const due = altDue ?? plannedDue;
  const labels = [...new Set([...(defaults.labels ?? []), ...p.labels])];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!p.title) return;
    const t: Partial<Task> = {
      ...defaults,
      title: p.title,
      listId,
      sectionId: p.listId && p.listId !== defaults.listId ? null : defaults.sectionId ?? null,
      due,
      labels,
    };
    if (p.time) { t.time = p.time; t.reminder = 0; ensureNotificationPermission(); }
    if (p.priority) t.priority = p.priority;
    if (p.recurrence) t.recurrence = p.recurrence;
    const id = act().addTask(t);
    act().toast(`Added “${p.title}”`, () => act().deleteTask(id));
    if (keepOpen) { setText(''); setAltDue(null); }
    else act().closeQuickAdd();
  };

  return (
    <Modal open={open} onClose={() => act().closeQuickAdd()} label="Quick add task">
      <form onSubmit={submit} className="p-4">
        <input
          autoFocus
          aria-label="New task"
          aria-describedby="quick-add-hint"
          placeholder="e.g. Call mom tomorrow 5pm #personal !p1"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="w-full bg-transparent text-lg outline-none placeholder:text-muted"
        />
        <div className="mt-3 flex min-h-7 flex-wrap gap-1.5" aria-live="polite">
          <Chip icon={<Folder size={12} />} color={list?.color}>{list?.name ?? 'Inbox'}</Chip>
          {due && <Chip icon={<CalendarDays size={12} />}>{friendlyDate(due)}{p.time && ` · ${formatTime(p.time)}`}</Chip>}
          {p.time && <Chip icon={<Bell size={12} />}>Reminder</Chip>}
          {p.priority && <Chip icon={<Flag size={12} />} color={PRIORITY_COLORS[p.priority]}>P{p.priority}</Chip>}
          {p.recurrence && <Chip icon={<Repeat size={12} />}>{recurrenceLabel(p.recurrence)}</Chip>}
          {labels.map((l) => <Chip key={l} icon={<Tag size={12} />}>{l}</Chip>)}
        </div>
        {(hint || altDue) && (
          <div className="mt-3 flex items-start gap-2 rounded-xl border border-warn/40 bg-warn/10 p-3 text-xs anim-pop-in" role="note">
            <Lightbulb size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden />
            {altDue ? (
              <p className="flex-1">
                Using the suggested day: <b>{friendlyDate(altDue)}</b>.{' '}
                <button type="button" className="font-semibold text-accent hover:underline" onClick={() => setAltDue(null)}>
                  Keep it today instead
                </button>
              </p>
            ) : hint && (
              <div className="flex-1">
                <p>{hint.message}</p>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <button type="button" className="font-semibold text-accent hover:underline" onClick={() => setAltDue(hint.to)}>
                    Use {friendlyDate(hint.to)} instead
                  </button>
                  <span className="text-muted">or just press Enter to keep today — it’s your call.</span>
                </p>
              </div>
            )}
          </div>
        )}
        <p id="quick-add-hint" className="mt-3 text-xs leading-relaxed text-muted">
          Try <b>tomorrow</b>, <b>fri</b>, <b>next week</b>, <b>jan 5</b>, <b>5pm</b> · <b>#list</b> or <b>@label</b> · <b>!p1</b>–<b>!p4</b> · <b>every monday</b>
        </p>
        <div className="mt-4 flex items-center gap-2 border-t border-line pt-3">
          <label className="mr-auto flex items-center gap-2 text-xs text-muted">
            <input type="checkbox" checked={keepOpen} onChange={(e) => setKeepOpen(e.target.checked)} />
            Add another
          </label>
          <button type="button" onClick={() => act().closeQuickAdd()} className="rounded-lg px-3 py-1.5 text-sm font-medium hover:bg-surface-2">
            Cancel
          </button>
          <button type="submit" disabled={!p.title}
            className="rounded-lg bg-accent px-4 py-1.5 text-sm font-semibold text-accent-fg disabled:opacity-40">
            Add task
          </button>
        </div>
      </form>
    </Modal>
  );
}
