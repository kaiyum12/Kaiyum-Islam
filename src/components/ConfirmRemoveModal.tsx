import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface ConfirmRemoveModalProps {
  accountEmail: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export const ConfirmRemoveModal: React.FC<ConfirmRemoveModalProps> = ({
  accountEmail,
  onCancel,
  onConfirm,
}) => {
  if (!accountEmail) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-remove-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 id="confirm-remove-title" className="text-base font-semibold text-slate-900">
              Disconnect Mailbox?
            </h3>
            <p className="text-sm text-slate-600 mt-1">
              Are you sure you want to remove <span className="font-mono font-medium text-slate-900">{accountEmail}</span> from your active Inbox Checker session?
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-lg hover:bg-rose-700 transition-colors"
          >
            Disconnect
          </button>
        </div>
      </div>
    </div>
  );
};
