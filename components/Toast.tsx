'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ToastVariant = 'info' | 'success' | 'error';

export interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

export interface ToastProps {
  message: string;
  variant?: ToastVariant;
  onDismiss?: () => void;
}

const VARIANT_STYLES: Record<ToastVariant, string> = {
  info: 'border-neutral-300 bg-white text-neutral-900',
  success: 'border-emerald-700 bg-emerald-50 text-emerald-950',
  error: 'border-red-700 bg-red-50 text-red-950',
};

const VARIANT_LABEL: Record<ToastVariant, string> = {
  info: 'Notice',
  success: 'Saved',
  error: 'Error',
};

export function Toast({ message, variant = 'info', onDismiss }: ToastProps) {
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      aria-live={variant === 'error' ? 'assertive' : 'polite'}
      className={`flex items-start justify-between gap-3 rounded border px-3.5 py-2.5 text-sm shadow-sm ${VARIANT_STYLES[variant]}`}
    >
      <div className="min-w-0 flex-1">
        <span className="mr-2 font-semibold uppercase tracking-wide text-xs">
          {VARIANT_LABEL[variant]}
        </span>
        <span className="break-words">{message}</span>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="shrink-0 rounded px-1.5 py-0.5 text-xs font-medium text-neutral-600 hover:bg-black/5 hover:text-neutral-900"
        >
          Close
        </button>
      ) : null}
    </div>
  );
}

interface ToastContextValue {
  push: (message: string, variant?: ToastVariant) => void;
  info: (message: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  dismiss: (id: number) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef<Map<number, number>>(new Map());

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (message: string, variant: ToastVariant = 'info') => {
      const trimmed = message.trim();
      if (!trimmed) return;
      const id = nextIdRef.current++;
      setItems((prev) => [...prev.slice(-4), { id, message: trimmed, variant }]);
      const durationMs = variant === 'error' ? 7000 : 4500;
      const timer = window.setTimeout(() => {
        timersRef.current.delete(id);
        setItems((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      push,
      info: (msg: string) => push(msg, 'info'),
      success: (msg: string) => push(msg, 'success'),
      error: (msg: string) => push(msg, 'error'),
      dismiss,
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      {items.length > 0 ? (
        <div
          aria-label="Notifications"
          className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-full max-w-sm flex-col gap-2"
        >
          {items.map((item) => (
            <div key={item.id} className="pointer-events-auto">
              <Toast
                message={item.message}
                variant={item.variant}
                onDismiss={() => dismiss(item.id)}
              />
            </div>
          ))}
        </div>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
