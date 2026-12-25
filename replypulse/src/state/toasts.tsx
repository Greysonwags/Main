import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CircleCheck, TriangleAlert, X } from 'lucide-react';

interface Toast {
  id: number;
  message: string;
  kind: 'done' | 'problem';
  action?: { label: string; run: () => void };
}

type Notify = (message: string, options?: { kind?: Toast['kind']; action?: Toast['action'] }) => void;

const ToastContext = createContext<Notify>(() => {});
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);

  const notify = useCallback<Notify>(
    (message, options) => {
      const id = nextId.current++;
      setToasts((all) => [...all.slice(-2), { id, message, kind: options?.kind ?? 'done', action: options?.action }]);
      setTimeout(() => dismiss(id), options?.action ? 7000 : 4500);
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={notify}>
      {children}
      {/* Lives outside #root so Undo still works while the reply sheet is open. */}
      {createPortal(
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
        {toasts.map((t) => (
          <div key={t.id} className="animate-rise pointer-events-auto flex max-w-md items-center gap-3 rounded-lg bg-ink py-2.5 pr-2 pl-3.5 text-white shadow-float">
            {t.kind === 'done' ? <CircleCheck size={16} className="shrink-0 text-[#7fd3a6]" /> : <TriangleAlert size={16} className="shrink-0 text-[#ffc46b]" />}
            <span>{t.message}</span>
            {t.action && (
              <button
                className="rounded px-2 py-1 font-medium text-white underline underline-offset-2 hover:bg-white/10"
                onClick={() => {
                  t.action!.run();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button aria-label="Dismiss" className="rounded p-1.5 text-white/70 hover:bg-white/10 hover:text-white" onClick={() => dismiss(t.id)}>
              <X size={14} />
            </button>
          </div>
        ))}
      </div>,
      document.body,
      )}
    </ToastContext.Provider>
  );
}
