import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { format, nextMonday } from 'date-fns';
import { Bell, CalendarDays, Check, Circle, Flag, Folder, Lightbulb, Plus, Repeat, Tag, Timer, Trash2, X } from 'lucide-react';
import { riskLabel } from '../lib/recommend';
import { useTodayPlan } from './SmartPlan';
import { act, useStore } from '../store';
import type { Priority, Recurrence, RecurrenceType, Status, Task } from '../types';
import { INBOX_ID, PRIORITY_COLORS, PRIORITY_NAMES, REMINDER_OPTIONS } from '../constants';
import { addDaysStr, friendlyDate, isOverdue, toStr, todayStr } from '../lib/dates';
import { allLabels } from '../lib/view';
import { ensureNotificationPermission, notificationsSupported } from '../lib/notify';
import { useMediaQuery } from '../hooks';
import { ProgressSlider } from './TaskRow';
import { IconButton } from './ui';

export default function TaskDetail() {
  const task = useStore((s) => s.tasks.find((t) => t.id === s.selectedId));
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  if (!task) return null;

  if (isDesktop)
    return (
      <aside aria-label="Task details" className="w-[400px] shrink-0 border-l border-line bg-surface anim-fade">
        <DetailBody key={task.id} task={task} />
      </aside>
    );
  return (
    <div role="dialog" aria-modal="true" aria-label="Task details" className="fixed inset-0 z-40 bg-surface anim-slide-up">
      <DetailBody key={task.id} task={task} />
    </div>
  );
}

function Field({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[1.25rem_1fr] gap-x-3 gap-y-1.5 py-3">
      <span className="mt-0.5 text-muted" aria-hidden>{icon}</span>
      <div className="min-w-0">
        <div className="mb-1.5 text-xs font-medium text-muted">{label}</div>
        {children}
      </div>
    </div>
  );
}

const STATUS_OPTS: { s: Status; label: string; icon: ReactNode }[] = [
  { s: 'todo', label: 'To do', icon: <Circle size={14} /> },
  { s: 'in_progress', label: 'In progress', icon: <span className="inline-block size-3.5 rounded-full border-2 border-current [background:linear-gradient(90deg,currentColor_50%,transparent_50%)]" /> },
  { s: 'done', label: 'Done', icon: <Check size={14} /> },
];

const REPEAT_OPTS: { value: RecurrenceType | 'none'; label: string }[] = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekdays', label: 'Every weekday (Mon–Fri)' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
  { value: 'yearly', label: 'Every year' },
  { value: 'custom', label: 'Custom…' },
];

/** Advisory card: shown only when this task is one of today's suggested moves (or at high risk of slipping). */
function Recommendation({ task }: { task: Task }) {
  const { plan, keptAll } = useTodayPlan();
  const move = keptAll ? undefined : plan.moves.find((m) => m.task.id === task.id);
  const risk = riskLabel(task);
  if (!move && !risk) return null;
  return (
    <div role="note" className="mt-4 rounded-xl border border-warn/40 bg-warn/10 p-3 text-sm">
      <div className="flex items-start gap-2">
        <Lightbulb size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden />
        <div className="min-w-0 flex-1">
          {move ? (
            <>
              <p className="font-medium">Suggestion: move to {friendlyDate(move.to)}</p>
              <p className="mt-0.5 text-xs text-muted">
                Today has {plan.count} tasks and your usual pace is ~{plan.capacity.value}/day.
              </p>
              <ul className="mt-1.5 space-y-0.5 text-xs text-muted">
                {move.reasons.map((r) => <li key={r}>• {r}</li>)}
              </ul>
              <div className="mt-2.5 flex gap-2">
                <button type="button" onClick={() => act().acceptMoves([{ id: task.id, to: move.to }])}
                  className="rounded-lg bg-accent px-3 py-1 text-xs font-semibold text-accent-fg">
                  Move to {friendlyDate(move.to)}
                </button>
                <button type="button" onClick={() => act().keepTask(task.id)}
                  className="rounded-lg border border-line px-3 py-1 text-xs font-medium hover:border-fg">
                  Keep today
                </button>
              </div>
            </>
          ) : (
            <p className="text-xs">{risk}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function DetailBody({ task }: { task: Task }) {
  const lists = useStore((s) => s.lists);
  const tasks = useStore((s) => s.tasks);
  const labels = useMemo(() => allLabels(tasks), [tasks]);
  const [labelDraft, setLabelDraft] = useState('');
  const [subDraft, setSubDraft] = useState('');
  const [perm, setPerm] = useState(() => (notificationsSupported() ? Notification.permission : 'denied'));
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const up = (p: Partial<Task>) => act().updateTask(task.id, p);
  const list = lists.find((l) => l.id === task.listId);
  const subDone = task.subtasks.filter((s) => s.done).length;

  // auto-grow the title
  useEffect(() => {
    const el = titleRef.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${el.scrollHeight}px`; }
  }, [task.title]);
  useEffect(() => { if (!task.title) titleRef.current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const askPermission = async () => setPerm((await ensureNotificationPermission()) ? 'granted' : Notification.permission);

  const setRepeat = (v: RecurrenceType | 'none') => {
    if (v === 'none') return up({ recurrence: null });
    const r: Recurrence = { type: v, interval: task.recurrence?.interval ?? 2, unit: task.recurrence?.unit ?? 'day' };
    up({ recurrence: r, due: task.due ?? todayStr() });
  };
  const addLabel = () => {
    const v = labelDraft.trim().toLowerCase().replace(/^[#@]/, '').replace(/\s+/g, '-');
    if (v && !task.labels.includes(v)) up({ labels: [...task.labels, v] });
    setLabelDraft('');
  };

  const dateShortcuts = [
    { label: 'Today', value: todayStr() },
    { label: 'Tomorrow', value: addDaysStr(1) },
    { label: 'Next week', value: toStr(nextMonday(new Date())) },
    { label: 'No date', value: null },
  ];

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-1 border-b border-line px-3 py-2">
        <span className="ml-1 flex min-w-0 flex-1 items-center gap-2 truncate text-sm text-muted">
          {list ? <span className="size-2 rounded-full" style={{ background: list.color }} /> : null}
          {list?.name ?? 'Inbox'}
        </span>
        <IconButton label="Start a 25-minute focus session" onClick={() => act().startFocus(task.id)}><Timer size={18} /></IconButton>
        <IconButton label="Delete task" className="hover:!text-danger" onClick={() => act().deleteTask(task.id)}><Trash2 size={18} /></IconButton>
        <IconButton label="Close details (Esc)" onClick={() => act().select(null)}><X size={18} /></IconButton>
      </header>

      <div className="flex-1 overflow-y-auto px-5 pb-10">
        <textarea
          ref={titleRef}
          rows={1}
          aria-label="Task title"
          placeholder="Task name"
          value={task.title}
          onChange={(e) => up({ title: e.target.value.replace(/\n/g, ' ') })}
          onBlur={() => { if (!task.title.trim()) up({ title: 'Untitled task' }); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }}
          className={`mt-4 w-full resize-none overflow-hidden bg-transparent text-xl font-semibold leading-snug outline-none focus-visible:rounded-md ${
            task.status === 'done' ? 'text-muted line-through' : ''}`}
        />

        {/* Status switch + progress slider */}
        <div className="mt-3" role="radiogroup" aria-label="Status">
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-surface-2 p-1">
            {STATUS_OPTS.map((o) => {
              const on = task.status === o.s;
              const tone = o.s === 'done' ? 'bg-success' : o.s === 'in_progress' ? 'bg-warn' : 'bg-muted';
              return (
                <button key={o.s} type="button" role="radio" aria-checked={on} onClick={() => act().setStatus(task.id, o.s)}
                  className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium transition-colors ${
                    on ? `${tone} text-white shadow-sm` : 'text-muted hover:text-fg'}`}>
                  {o.icon} {o.label}
                </button>
              );
            })}
          </div>
          {task.status === 'in_progress' && <div className="mt-3"><ProgressSlider task={task} /></div>}
        </div>

        <Recommendation task={task} />

        <div className="mt-2 divide-y divide-line">
          <Field icon={<CalendarDays size={18} />} label="Due date">
            <div className="flex flex-wrap gap-2">
              <input type="date" aria-label="Due date" className={`field w-auto ${isOverdue(task) ? '!text-danger' : ''}`}
                value={task.due ?? ''} onChange={(e) => up({ due: e.target.value || null, ...(e.target.value ? {} : { time: null }) })} />
              <input type="time" aria-label="Due time" className="field w-auto" value={task.time ?? ''}
                onChange={(e) => up({
                  time: e.target.value || null,
                  due: task.due ?? todayStr(),
                  reminder: e.target.value ? task.reminder ?? 0 : null,
                })} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {dateShortcuts.map((d) => (
                <button key={d.label} type="button"
                  aria-pressed={task.due === d.value}
                  onClick={() => up({ due: d.value, ...(d.value ? {} : { time: null }) })}
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
                    task.due === d.value ? 'border-accent bg-accent/10 text-accent' : 'border-line hover:border-accent'}`}>
                  {d.label}
                </button>
              ))}
            </div>
          </Field>

          <Field icon={<Bell size={18} />} label="Reminder">
            <select className="field" aria-label="Reminder" disabled={!task.time}
              value={task.reminder == null ? '' : String(task.reminder)}
              onChange={(e) => { up({ reminder: e.target.value === '' ? null : Number(e.target.value) }); if (e.target.value !== '') askPermission(); }}>
              {REMINDER_OPTIONS.map((o) => <option key={o.label} value={o.value == null ? '' : o.value}>{o.label}</option>)}
            </select>
            {!task.time && <p className="mt-1 text-xs text-muted">Set a due time to enable reminders.</p>}
            {task.time && task.reminder != null && perm !== 'granted' && notificationsSupported() && (
              <p className="mt-1.5 text-xs text-muted">
                {perm === 'denied' ? 'Notifications are blocked in your browser settings — you’ll get in-app reminders only.' : (
                  <button type="button" className="font-medium text-accent hover:underline" onClick={askPermission}>
                    Allow browser notifications
                  </button>
                )}
              </p>
            )}
          </Field>

          <Field icon={<Repeat size={18} />} label="Repeat">
            <select className="field" aria-label="Repeat" value={task.recurrence?.type ?? 'none'}
              onChange={(e) => setRepeat(e.target.value as RecurrenceType | 'none')}>
              {REPEAT_OPTS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            {task.recurrence?.type === 'custom' && (
              <div className="mt-2 flex items-center gap-2 text-sm">
                Every
                <input type="number" min={1} max={365} aria-label="Repeat interval" className="field w-20"
                  value={task.recurrence.interval}
                  onChange={(e) => up({ recurrence: { ...task.recurrence!, interval: Math.max(1, Number(e.target.value) || 1) } })} />
                <select className="field w-auto" aria-label="Repeat unit" value={task.recurrence.unit}
                  onChange={(e) => up({ recurrence: { ...task.recurrence!, unit: e.target.value as Recurrence['unit'] } })}>
                  <option value="day">days</option><option value="week">weeks</option>
                  <option value="month">months</option><option value="year">years</option>
                </select>
              </div>
            )}
          </Field>

          <Field icon={<Flag size={18} />} label="Priority">
            <div className="flex gap-1.5" role="radiogroup" aria-label="Priority">
              {([1, 2, 3, 4] as Priority[]).map((p) => (
                <button key={p} type="button" role="radio" aria-checked={task.priority === p} title={PRIORITY_NAMES[p]}
                  onClick={() => up({ priority: p })}
                  className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-sm font-medium transition-colors ${
                    task.priority === p ? 'border-current' : 'border-line text-muted hover:text-fg'}`}
                  style={task.priority === p ? { color: PRIORITY_COLORS[p] } : undefined}>
                  <Flag size={13} fill={p < 4 ? PRIORITY_COLORS[p] : 'none'} color={PRIORITY_COLORS[p]} aria-hidden /> P{p}
                </button>
              ))}
            </div>
          </Field>

          <Field icon={<Folder size={18} />} label="List">
            <div className="flex flex-wrap gap-2">
              <select className="field w-auto" aria-label="List" value={task.listId}
                onChange={(e) => up({ listId: e.target.value, sectionId: null })}>
                <option value={INBOX_ID}>Inbox</option>
                {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              {list && list.sections.length > 0 && (
                <select className="field w-auto" aria-label="Section" value={task.sectionId ?? ''}
                  onChange={(e) => up({ sectionId: e.target.value || null })}>
                  <option value="">No section</option>
                  {list.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              )}
            </div>
          </Field>

          <Field icon={<Tag size={18} />} label="Labels">
            <div className="flex flex-wrap items-center gap-1.5">
              {task.labels.map((l) => (
                <span key={l} className="inline-flex items-center gap-1 rounded-full bg-accent/10 py-0.5 pl-2.5 pr-1 text-xs font-medium text-accent">
                  {l}
                  <button type="button" aria-label={`Remove label ${l}`} className="rounded-full p-0.5 hover:bg-accent/20"
                    onClick={() => up({ labels: task.labels.filter((x) => x !== l) })}>
                    <X size={12} />
                  </button>
                </span>
              ))}
              <input list="label-suggestions" aria-label="Add label" placeholder="Add label…" className="field w-32 py-1 text-xs"
                value={labelDraft} onChange={(e) => setLabelDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addLabel(); } }}
                onBlur={addLabel} />
              <datalist id="label-suggestions">
                {labels.filter((l) => !task.labels.includes(l)).map((l) => <option key={l} value={l} />)}
              </datalist>
            </div>
          </Field>
        </div>

        {/* Subtasks */}
        <section className="mt-4" aria-label="Subtasks">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Subtasks</h3>
            {task.subtasks.length > 0 && <span className="text-xs text-muted">{subDone}/{task.subtasks.length} done</span>}
          </div>
          {task.subtasks.length > 0 && (
            <div className="mb-2 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <div className="h-full bg-success transition-[width]" style={{ width: `${(subDone / task.subtasks.length) * 100}%` }} />
            </div>
          )}
          <ul className="space-y-1">
            {task.subtasks.map((st) => (
              <li key={st.id} className="group flex items-center gap-2 rounded-lg px-1 hover:bg-surface-2">
                <input type="checkbox" className="size-4 shrink-0" checked={st.done} aria-label={`Done: ${st.title}`}
                  onChange={(e) => act().updateSubtask(task.id, st.id, { done: e.target.checked })} />
                <input aria-label="Subtask" className={`min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none ${st.done ? 'text-muted line-through' : ''}`}
                  value={st.title} onChange={(e) => act().updateSubtask(task.id, st.id, { title: e.target.value })}
                  onBlur={(e) => { if (!e.target.value.trim()) act().deleteSubtask(task.id, st.id); }} />
                <IconButton label={`Delete subtask ${st.title}`} className="size-7 opacity-60 group-hover:opacity-100"
                  onClick={() => act().deleteSubtask(task.id, st.id)}>
                  <X size={14} />
                </IconButton>
              </li>
            ))}
          </ul>
          <form className="mt-1 flex items-center gap-2 px-1"
            onSubmit={(e) => { e.preventDefault(); if (subDraft.trim()) act().addSubtask(task.id, subDraft.trim()); setSubDraft(''); }}>
            <Plus size={16} className="shrink-0 text-accent" aria-hidden />
            <input aria-label="Add subtask" placeholder="Add a subtask" className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none"
              value={subDraft} onChange={(e) => setSubDraft(e.target.value)} />
          </form>
        </section>

        <section className="mt-5">
          <label htmlFor="task-notes" className="mb-2 block text-sm font-semibold">Notes</label>
          <textarea id="task-notes" rows={4} placeholder="Add details, links or context…" className="field resize-y leading-relaxed"
            value={task.notes} onChange={(e) => up({ notes: e.target.value })} />
        </section>

        <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs text-muted">
          <dt>Created</dt><dd>{format(task.createdAt, 'd MMM yyyy, h:mm a')}</dd>
          {task.completedAt && (<><dt>Completed</dt><dd>{format(task.completedAt, 'd MMM yyyy, h:mm a')}</dd></>)}
          {task.focusMinutes > 0 && (<><dt>Focus time</dt><dd>{task.focusMinutes} min</dd></>)}
        </dl>
      </div>
    </div>
  );
}
