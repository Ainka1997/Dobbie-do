import { useMemo } from 'react';
import { CalendarDays, Columns3, List, PanelLeft, Search, SlidersHorizontal, X } from 'lucide-react';
import { act, useStore } from '../store';
import type { Filters, Layout, Priority, SortKey } from '../types';
import { allLabels, filtersActive, viewTitle } from '../lib/view';
import { IconButton, Segmented, usePopover } from './ui';

export default function Header() {
  const view = useStore((s) => s.view);
  const lists = useStore((s) => s.lists);
  const search = useStore((s) => s.search);
  const layout = useStore((s) => s.layout);
  const title = viewTitle(view, lists, search);
  const list = view.startsWith('list:') ? lists.find((l) => l.id === view.slice(5)) : null;

  return (
    <header className="flex h-14 shrink-0 items-center gap-1.5 border-b border-line bg-surface px-2 md:gap-2 md:px-4">
      <div className="hidden md:block">
        <IconButton label="Toggle sidebar ([)" onClick={() => act().toggleSidebar()}>
          <PanelLeft size={18} />
        </IconButton>
      </div>
      <h1 className="flex min-w-0 flex-1 items-center gap-2 truncate px-2 text-lg font-semibold">
        {list && <span className="size-3 shrink-0 rounded-full" style={{ background: list.color }} aria-hidden />}
        <span className="truncate">{title}</span>
      </h1>
      <SearchBox />
      {view !== 'stats' && (
        <>
          <Segmented<Layout>
            label="Layout"
            size="sm"
            value={layout}
            onChange={(l) => act().setLayout(l)}
            options={[
              { value: 'list', label: 'List (L)', icon: <List size={15} />, hideLabel: true },
              { value: 'board', label: 'Board (B)', icon: <Columns3 size={15} />, hideLabel: true },
              { value: 'calendar', label: 'Calendar (C)', icon: <CalendarDays size={15} />, hideLabel: true },
            ]}
          />
          {view !== 'completed' && <SortFilterMenu />}
        </>
      )}
    </header>
  );
}

function SearchBox() {
  const search = useStore((s) => s.search);
  return (
    <div className="relative">
      <Search size={16} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
      <input
        id="global-search"
        type="search"
        aria-label="Search all tasks (/)"
        placeholder="Search"
        value={search}
        onChange={(e) => act().setSearch(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') { act().setSearch(''); e.currentTarget.blur(); } }}
        className="h-9 w-9 rounded-lg border border-transparent bg-surface-2 pl-8 pr-2 text-sm transition-[width] duration-200 placeholder:text-transparent focus:w-44 focus:border-line focus:placeholder:text-muted sm:w-48 sm:placeholder:text-muted sm:focus:w-60 [&:not(:placeholder-shown)]:w-44 sm:[&:not(:placeholder-shown)]:w-60"
      />
    </div>
  );
}

const SORTS: { value: SortKey; label: string }[] = [
  { value: 'manual', label: 'Manual (drag to reorder)' },
  { value: 'due', label: 'Due date' },
  { value: 'priority', label: 'Priority' },
  { value: 'name', label: 'Name' },
  { value: 'created', label: 'Date created (newest)' },
];

function SortFilterMenu() {
  const sort = useStore((s) => s.sort);
  const filters = useStore((s) => s.filters);
  const tasks = useStore((s) => s.tasks);
  const labels = useMemo(() => allLabels(tasks), [tasks]);
  const pop = usePopover();
  const active = filtersActive(filters) || sort !== 'manual';

  return (
    <div ref={pop.ref} className="relative">
      <IconButton label="Sort and filter" aria-expanded={pop.open} onClick={() => pop.setOpen(!pop.open)}
        className={active ? '!text-accent' : ''}>
        <SlidersHorizontal size={18} />
        {active && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-accent" aria-hidden />}
      </IconButton>
      {pop.open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-64 space-y-3 rounded-2xl border border-line bg-surface p-4 shadow-xl anim-pop-in">
          <label className="block text-xs font-medium text-muted">
            Sort by
            <select className="field mt-1" value={sort} onChange={(e) => act().setSort(e.target.value as SortKey)}>
              {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select>
          </label>
          <label className="block text-xs font-medium text-muted">
            Priority
            <select className="field mt-1" value={filters.priority ?? ''}
              onChange={(e) => act().setFilters({ priority: e.target.value ? (Number(e.target.value) as Priority) : null })}>
              <option value="">Any priority</option>
              {[1, 2, 3, 4].map((p) => <option key={p} value={p}>Priority {p}</option>)}
            </select>
          </label>
          <label className="block text-xs font-medium text-muted">
            Label
            <select className="field mt-1" value={filters.label ?? ''} onChange={(e) => act().setFilters({ label: e.target.value || null })}>
              <option value="">Any label</option>
              {labels.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
          </label>
          <label className="block text-xs font-medium text-muted">
            Date
            <select className="field mt-1" value={filters.date} onChange={(e) => act().setFilters({ date: e.target.value as Filters['date'] })}>
              <option value="any">Any date</option>
              <option value="overdue">Overdue</option>
              <option value="today">Due today</option>
              <option value="week">Next 7 days</option>
              <option value="nodate">No date</option>
            </select>
          </label>
          {active && (
            <button type="button" className="flex items-center gap-1 text-sm font-medium text-accent hover:underline"
              onClick={() => { act().setSort('manual'); act().setFilters({ priority: null, label: null, date: 'any' }); }}>
              <X size={14} /> Reset
            </button>
          )}
        </div>
      )}
    </div>
  );
}
