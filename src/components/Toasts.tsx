import { useEffect } from 'react';
import { Undo2, X } from 'lucide-react';
import { act, useStore } from '../store';
import type { Toast } from '../store';

export default function Toasts() {
  const toasts = useStore((s) => s.toasts);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-20 left-1/2 z-[60] flex w-[min(92vw,420px)] -translate-x-1/2 flex-col items-center gap-2 md:bottom-6"
    >
      {toasts.map((t) => <ToastItem key={t.id} toast={t} />)}
    </div>
  );
}

function ToastItem({ toast }: { toast: Toast }) {
  useEffect(() => {
    const h = window.setTimeout(() => act().dismissToast(toast.id), toast.undo ? 6000 : 3500);
    return () => window.clearTimeout(h);
  }, [toast.id, toast.undo]);

  return (
    <div role="status" className="pointer-events-auto flex w-full items-center gap-3 rounded-xl bg-fg px-4 py-2.5 text-bg shadow-lg anim-pop-in">
      <span className="flex-1 text-sm">{toast.message}</span>
      {toast.undo && (
        <button
          type="button"
          className="flex items-center gap-1 rounded-md px-2 py-1 text-sm font-semibold hover:bg-bg/15"
          onClick={() => { toast.undo!(); act().dismissToast(toast.id); }}
        >
          <Undo2 size={15} aria-hidden /> Undo
        </button>
      )}
      <button type="button" aria-label="Dismiss" className="rounded-md p-1 opacity-70 hover:opacity-100" onClick={() => act().dismissToast(toast.id)}>
        <X size={15} />
      </button>
    </div>
  );
}
