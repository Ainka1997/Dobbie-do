import type { ReactNode } from 'react';
import { CalendarDays, CalendarRange, Inbox, Menu, Plus } from 'lucide-react';
import { act, useStore } from '../store';
import type { ViewId } from '../types';
import { defaultsForView } from '../lib/view';

function Tab({ view, icon, label }: { view: ViewId; icon: ReactNode; label: string }) {
  const active = useStore((s) => s.view === view);
  return (
    <li>
      <button type="button" aria-current={active ? 'page' : undefined} onClick={() => act().setView(view)}
        className={`flex w-full flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? 'text-accent' : 'text-muted'}`}>
        {icon}{label}
      </button>
    </li>
  );
}

export default function MobileNav() {
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      <ul className="grid grid-cols-5 items-center">
        <Tab view="inbox" icon={<Inbox size={20} />} label="Inbox" />
        <Tab view="today" icon={<CalendarDays size={20} />} label="Today" />
        <li className="flex justify-center">
          <button type="button" aria-label="Add task"
            onClick={() => act().openQuickAdd(defaultsForView(act().view))}
            className="-mt-5 grid size-14 place-items-center rounded-full bg-accent text-accent-fg shadow-lg active:scale-95">
            <Plus size={26} />
          </button>
        </li>
        <Tab view="upcoming" icon={<CalendarRange size={20} />} label="Upcoming" />
        <li>
          <button type="button" onClick={() => act().toggleSidebar(true)}
            className="flex w-full flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-muted">
            <Menu size={20} />More
          </button>
        </li>
      </ul>
    </nav>
  );
}
