import { useEffect, useState } from 'react';
import { act, useStore } from './store';
import { defaultsForView } from './lib/view';
import { formatTime } from './lib/dates';
import { notify } from './lib/notify';
import type { ViewId } from './types';

export function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return matches;
}

export function useTheme() {
  const theme = useStore((s) => s.theme);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111214' : '#f7f7f8');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

/** Fires browser notifications (and an in-app toast) for due reminders. */
export function useReminders() {
  useEffect(() => {
    const check = () => {
      const { tasks, notified, markNotified, toast } = act();
      const now = Date.now();
      for (const t of tasks) {
        if (t.status === 'done' || !t.due || !t.time || t.reminder == null) continue;
        const at = new Date(`${t.due}T${t.time}:00`).getTime() - t.reminder * 60_000;
        const key = `${t.id}@${t.due}T${t.time}-${t.reminder}`;
        if (now >= at && now - at < 6 * 3_600_000 && !notified.includes(key)) {
          markNotified(key);
          const body = t.reminder === 0 ? 'Due now' : `Due at ${formatTime(t.time)}`;
          notify(t.title, body);
          toast(`⏰ ${t.title} — ${body}`);
        }
      }
    };
    check();
    const h = window.setInterval(check, 20_000);
    return () => window.clearInterval(h);
  }, []);
}

const GO: Record<string, ViewId> = { i: 'inbox', t: 'today', u: 'upcoming', c: 'completed', s: 'stats' };

function moveFocus(dir: 1 | -1) {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-task-row]')];
  if (!rows.length) return;
  const i = rows.indexOf(document.activeElement as HTMLElement);
  const next = i < 0 ? rows[dir > 0 ? 0 : rows.length - 1] : rows[Math.min(rows.length - 1, Math.max(0, i + dir))];
  next.focus();
  next.scrollIntoView({ block: 'nearest' });
}

export function useShortcuts() {
  useEffect(() => {
    let gPending = false;
    let gTimer = 0;
    const onKey = (e: KeyboardEvent) => {
      const s = act();
      const target = e.target as HTMLElement;
      const typing = !!target.closest?.('input, textarea, select, [contenteditable="true"]');

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        s.openQuickAdd(defaultsForView(s.view));
        return;
      }
      if (s.quickAdd.open || s.helpOpen) return; // the open dialog handles its own keys
      if (e.key === 'Escape') {
        if (typing) target.blur();
        else if (s.selectedId) s.select(null);
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

      if (gPending) {
        gPending = false;
        window.clearTimeout(gTimer);
        const v = GO[e.key.toLowerCase()];
        if (v) { e.preventDefault(); s.setView(v); }
        return;
      }
      const onRow = !!target.closest?.('[data-task-row]');
      switch (e.key) {
        case 'q': e.preventDefault(); s.openQuickAdd(defaultsForView(s.view)); break;
        case '/': e.preventDefault(); document.getElementById('global-search')?.focus(); break;
        case '?': e.preventDefault(); s.setHelp(true); break;
        case '[': s.toggleSidebar(); break;
        case 'g': gPending = true; gTimer = window.setTimeout(() => { gPending = false; }, 1200); break;
        case 'l': s.setLayout('list'); break;
        case 'b': s.setLayout('board'); break;
        case 'c': s.setLayout('calendar'); break;
        case 'j': e.preventDefault(); moveFocus(1); break;
        case 'k': e.preventDefault(); moveFocus(-1); break;
        case 'ArrowDown': if (onRow) { e.preventDefault(); moveFocus(1); } break;
        case 'ArrowUp': if (onRow) { e.preventDefault(); moveFocus(-1); } break;
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
