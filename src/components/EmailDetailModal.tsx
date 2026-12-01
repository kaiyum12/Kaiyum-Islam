import React from 'react';
import { X, Inbox, ShieldAlert, Clock, Mail, Folder } from 'lucide-react';
import type { CheckedEmail } from '../types/inbox';

interface EmailDetailModalProps {
  email: CheckedEmail | null;
  accountEmail?: string;
  onClose: () => void;
}

export const EmailDetailModal: React.FC<EmailDetailModalProps> = ({
  email,
  accountEmail,
  onClose,
}) => {
  if (!email) return null;

  const isSpam = email.placement === 'spam';
  const dateObj = new Date(email.timestamp);
  const formattedDateTime = Number.isNaN(dateObj.getTime())
    ? email.timestamp
    : dateObj.toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="email-detail-subject"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-slate-200">
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-2">
              {isSpam ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-600 text-white">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Spam Placement
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-600 text-white">
                  <Inbox className="w-3.5 h-3.5" />
                  Inbox Placement
                </span>
              )}
              <span className="text-xs text-slate-500 font-mono">
                {email.folderLabel}
              </span>
            </div>
            <h2 id="email-detail-subject" className="text-lg font-semibold text-slate-900 break-words">
              {email.subject}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors shrink-0"
            aria-label="Close detail"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5 mb-1">
                <Mail className="w-3.5 h-3.5" />
                Sender
              </dt>
              <dd className="font-medium text-slate-900 break-words">{email.senderName}</dd>
              <dd className="text-xs text-slate-600 font-mono break-all">{email.senderEmail}</dd>
            </div>

            <div>
              <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5 mb-1">
                <Clock className="w-3.5 h-3.5" />
                Received Time
              </dt>
              <dd className="font-mono tabular-nums text-slate-900">{formattedDateTime}</dd>
            </div>

            <div>
              <dt className="text-xs font-medium text-slate-500 flex items-center gap-1.5 mb-1">
                <Folder className="w-3.5 h-3.5" />
                Receiving Mailbox
              </dt>
              <dd className="text-slate-900 font-mono text-xs break-all">
                {accountEmail || email.toEmail || 'Connected account'}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium text-slate-500 mb-1">Detected Folder</dt>
              <dd className="text-slate-900 text-xs font-mono">{email.folderLabel}</dd>
            </div>
          </dl>

          {email.snippet && (
            <div className="pt-4 border-t border-slate-200">
              <div className="text-xs font-medium text-slate-500 mb-1.5">Message Preview</div>
              <p className="text-sm text-slate-700 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-3.5">
                {email.snippet}
              </p>
            </div>
          )}

          {email.labels && email.labels.length > 0 && (
            <div className="pt-2">
              <div className="text-xs font-medium text-slate-500 mb-1">
                Mailbox Labels: <span className="font-mono text-slate-700">{email.labels.join(' · ')}</span>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
