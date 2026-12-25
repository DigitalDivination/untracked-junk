import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastData {
  id: number;
  message: string;
  tone: 'success' | 'error' | 'info';
  actionLabel?: string;
  onAction?: () => void;
}

export type ToastTone = 'success' | 'error' | 'info';

export type Notify = (
  message: string,
  tone?: ToastTone,
  action?: { label: string; onClick: () => void },
) => void;

export function Toast({ toast, onDismiss }: { toast: ToastData; onDismiss: () => void }) {
  const icon =
    toast.tone === 'success' ? (
      <CheckCircle2 size={17} className="toast-icon toast-success" />
    ) : toast.tone === 'error' ? (
      <AlertCircle size={17} className="toast-icon toast-error" />
    ) : (
      <Info size={17} className="toast-icon toast-info" />
    );

  return (
    <div className={`toast toast-${toast.tone}`} role="status" aria-live="polite">
      {icon}
      <span className="toast-message">{toast.message}</span>
      {toast.actionLabel && toast.onAction ? (
        <button type="button" className="toast-action" onClick={toast.onAction}>
          {toast.actionLabel}
        </button>
      ) : null}
      <button type="button" className="toast-close" onClick={onDismiss} aria-label="关闭提示">
        <X size={14} />
      </button>
    </div>
  );
}
