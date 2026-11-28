import { useEffect, useState } from 'react';
import { Pause, Play, SkipForward, Square, Timer } from 'lucide-react';
import { act, useStore } from '../store';
import { BREAK_MS, FOCUS_MS } from '../constants';
import { notify } from '../lib/notify';
import { IconButton } from './ui';

/** Pomodoro timer linked to a task: 25 min focus, 5 min break. */
export default function FocusTimer() {
  const focus = useStore((s) => s.focus);
  const task = useStore((s) => (s.focus ? s.tasks.find((t) => t.id === s.focus!.taskId) : undefined));
  const [, tick] = useState(0);

  useEffect(() => {
    if (!focus?.endsAt) return;
    const h = window.setInterval(() => tick((x) => x + 1), 1000);
    return () => window.clearInterval(h);
  }, [focus?.endsAt]);

  const remaining = focus ? (focus.endsAt ? Math.max(0, focus.endsAt - Date.now()) : focus.remaining) : 0;

  useEffect(() => {
    if (!focus?.endsAt || remaining > 0) return;
    if (focus.mode === 'focus') {
      act().addFocusMinutes(focus.taskId, FOCUS_MS / 60_000);
      notify('Focus session complete 🎯', 'Nice work — take a 5-minute break.');
      act().toast('Focus session complete — break time!');
      act().setFocus({ ...focus, mode: 'break', endsAt: Date.now() + BREAK_MS, remaining: BREAK_MS });
    } else {
      notify('Break over', `Back to: ${task?.title ?? 'your task'}`);
      act().setFocus({ ...focus, mode: 'focus', endsAt: null, remaining: FOCUS_MS });
    }
  });

  if (!focus) return null;
  const total = focus.mode === 'focus' ? FOCUS_MS : BREAK_MS;
  const mm = String(Math.floor(remaining / 60_000)).padStart(2, '0');
  const ss = String(Math.floor((remaining % 60_000) / 1000)).padStart(2, '0');
  const running = !!focus.endsAt;

  const stop = () => {
    if (focus.mode === 'focus') {
      const mins = Math.floor((FOCUS_MS - remaining) / 60_000);
      if (mins > 0) act().addFocusMinutes(focus.taskId, mins);
    }
    act().setFocus(null);
  };

  return (
    <div role="timer" aria-label={`${focus.mode === 'focus' ? 'Focus' : 'Break'} timer, ${mm}:${ss} left`}
      className="fixed bottom-20 right-3 z-30 w-64 rounded-2xl border border-line bg-surface p-3 shadow-xl anim-pop-in md:bottom-6 md:right-6">
      <div className="flex items-center gap-2 text-xs font-medium text-muted">
        <Timer size={14} aria-hidden className={focus.mode === 'focus' ? 'text-accent' : 'text-success'} />
        {focus.mode === 'focus' ? 'Focus' : 'Break'}
        {!running && <span className="text-warn">· paused</span>}
      </div>
      <button type="button" className="mt-0.5 block w-full truncate text-left text-sm font-medium hover:underline"
        onClick={() => task && act().select(task.id)}>
        {task?.title ?? 'Task'}
      </button>
      <div className="mt-1 flex items-center gap-1">
        <span className="flex-1 text-3xl font-semibold tabular-nums tracking-tight">{mm}:{ss}</span>
        {running ? (
          <IconButton label="Pause" onClick={() => act().setFocus({ ...focus, endsAt: null, remaining })}><Pause size={18} /></IconButton>
        ) : (
          <IconButton label="Resume" onClick={() => act().setFocus({ ...focus, endsAt: Date.now() + remaining })}><Play size={18} /></IconButton>
        )}
        <IconButton label={focus.mode === 'focus' ? 'Skip to break' : 'Skip break'}
          onClick={() => act().setFocus(focus.mode === 'focus'
            ? { ...focus, mode: 'break', endsAt: Date.now() + BREAK_MS, remaining: BREAK_MS }
            : { ...focus, mode: 'focus', endsAt: Date.now() + FOCUS_MS, remaining: FOCUS_MS })}>
          <SkipForward size={18} />
        </IconButton>
        <IconButton label="Stop timer" onClick={stop}><Square size={16} /></IconButton>
      </div>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
        <div className={`h-full ${focus.mode === 'focus' ? 'bg-accent' : 'bg-success'}`} style={{ width: `${(1 - remaining / total) * 100}%` }} />
      </div>
    </div>
  );
}
