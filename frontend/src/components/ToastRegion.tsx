import React from 'react';
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  kind: 'success' | 'info' | 'warning' | 'error';
  title: string;
  detail?: string;
}

export const ToastRegion: React.FC<{
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}> = ({ toasts, onDismiss }) => {
  const icons = {
    success: <CheckCircle2 className="w-4 h-4 text-[#176B40] shrink-0" />,
    info: <Info className="w-4 h-4 text-[#258A4B] shrink-0" />,
    warning: <AlertTriangle className="w-4 h-4 text-[#E9A23B] shrink-0" />,
    error: <XCircle className="w-4 h-4 text-[#DC5555] shrink-0" />,
  };

  return (
    <div
      role="region"
      aria-label="Notifications"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="pointer-events-auto bg-white border border-[#E2E8E2] rounded-lg shadow-lg p-3.5 flex items-start gap-2.5"
        >
          <div className="mt-0.5">{icons[t.kind]}</div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-[#26332D]">{t.title}</p>
            {t.detail && <p className="text-xs text-[#647067] mt-0.5 leading-relaxed">{t.detail}</p>}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label={`Dismiss ${t.title}`}
            className="text-[#647067] hover:text-[#26332D] p-0.5 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
};
