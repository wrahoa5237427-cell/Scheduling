import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { IconAlert, IconCheck } from './icons';

interface ToastItem {
  id: number;
  kind: 'error' | 'info';
  text: string;
  action?: { label: string; onClick: () => void };
}

interface ToastApi {
  error: (text: string) => void;
  info: (text: string) => void;
  /** Thông báo có nút hoàn tác: ưu tiên hơn hộp xác nhận khi xóa. */
  undo: (text: string, onUndo: () => void) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((prev) => prev.filter((i) => i.id !== id)), []);
  const push = useCallback(
    (item: Omit<ToastItem, 'id'>, ms: number) => {
      const id = nextId.current++;
      setItems((prev) => [...prev.slice(-2), { ...item, id }]);
      window.setTimeout(() => dismiss(id), ms);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      error: (text) => push({ kind: 'error', text }, 8000),
      info: (text) => push({ kind: 'info', text }, 4000),
      undo: (text, onUndo) => {
        const id = nextId.current;
        push({ kind: 'info', text, action: { label: 'Hoàn tác', onClick: () => { dismiss(id); onUndo(); } } }, 8000);
      },
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={item.kind === 'error' ? 'toast is-error' : 'toast'} role={item.kind === 'error' ? 'alert' : 'status'}>
            {item.kind === 'error' ? <IconAlert /> : <IconCheck />}
            <span>{item.text}</span>
            {item.action && (
              <button type="button" className="toast-action" onClick={item.action.onClick}>
                {item.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
