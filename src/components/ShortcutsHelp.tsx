import { X } from 'lucide-react';
import { act, useStore } from '../store';
import { IconButton, Modal } from './ui';

const GROUPS: { title: string; items: [string[], string][] }[] = [
  {
    title: 'General',
    items: [
      [['Q'], 'Quick add a task'],
      [['Ctrl', 'K'], 'Quick add (works anywhere)'],
      [['/'], 'Search all tasks'],
      [['['], 'Show / hide sidebar'],
      [['?'], 'Show this help'],
      [['Esc'], 'Close panel or dialog'],
    ],
  },
  {
    title: 'Go to',
    items: [
      [['G', 'I'], 'Inbox'],
      [['G', 'T'], 'Today'],
      [['G', 'U'], 'Upcoming'],
      [['G', 'C'], 'Completed'],
      [['G', 'S'], 'Productivity stats'],
    ],
  },
  {
    title: 'Layout',
    items: [
      [['L'], 'List view'],
      [['B'], 'Board view'],
      [['C'], 'Calendar view'],
    ],
  },
  {
    title: 'On a focused task',
    items: [
      [['J'], 'Next task'],
      [['K'], 'Previous task'],
      [['Enter'], 'Open details'],
      [['X'], 'Complete / reopen'],
      [['1–4'], 'Set priority'],
      [['Del'], 'Delete (with undo)'],
      [['Space'], 'Pick up / drop when focused on the drag handle'],
    ],
  },
];

export default function ShortcutsHelp() {
  const open = useStore((s) => s.helpOpen);
  return (
    <Modal open={open} onClose={() => act().setHelp(false)} label="Keyboard shortcuts" className="max-w-2xl">
      <div className="flex items-center border-b border-line px-5 py-3">
        <h2 className="flex-1 text-base font-semibold">Keyboard shortcuts</h2>
        <IconButton label="Close" onClick={() => act().setHelp(false)}><X size={18} /></IconButton>
      </div>
      <div className="grid max-h-[65vh] gap-6 overflow-y-auto p-5 sm:grid-cols-2">
        {GROUPS.map((g) => (
          <section key={g.title}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{g.title}</h3>
            <dl className="space-y-1.5">
              {g.items.map(([keys, label]) => (
                <div key={label} className="flex items-center justify-between gap-3 text-sm">
                  <dt>{label}</dt>
                  <dd className="flex shrink-0 gap-1">
                    {keys.map((k) => (
                      <kbd key={k} className="min-w-6 rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-center font-sans text-xs font-medium">{k}</kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <p className="text-xs text-muted sm:col-span-2">On a phone: swipe a task right to complete it, or left to delete it.</p>
      </div>
    </Modal>
  );
}
