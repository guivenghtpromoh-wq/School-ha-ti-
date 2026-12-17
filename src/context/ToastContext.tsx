import React, { createContext, useContext, useState, useCallback } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

interface Toast {
  id: string;
  message: string;
  type: ToastType;
}

interface ToastContextType {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    const id = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `t_${Date.now()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="fixed inset-x-0 bottom-5 z-50 flex flex-col items-center gap-2 px-4 pointer-events-none sm:inset-x-auto sm:right-5 sm:items-end"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.type === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto flex w-full max-w-[360px] items-start justify-between gap-3 rounded-lg border border-[#39423D] bg-[#202522] px-4 py-3 text-sm text-white shadow-xl"
          >
            <div className="flex min-w-0 items-start gap-2.5">
              {toast.type === 'success' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#A8C9B5]" />}
              {toast.type === 'error' && <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#E5A5A1]" />}
              {toast.type === 'info' && <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#B8C5BE]" />}
              <span className="font-normal leading-5">{toast.message}</span>
            </div>
            <button
              type="button"
              aria-label="Fermer"
              onClick={() => removeToast(toast.id)}
              className="shrink-0 text-white/60 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextType => {
  const context = useContext(ToastContext);
  return context || { showToast: (msg: string) => console.log(msg) };
};
