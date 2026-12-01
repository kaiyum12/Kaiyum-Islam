import React, { useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Inbox,
  ShieldAlert,
  RefreshCw,
  Trash2,
  KeyRound,
  AlertCircle,
  Copy,
  Check,
} from 'lucide-react';
import type { CheckedEmail, EmailAccount } from '../types/inbox';
import { ProviderEmblem } from './ProviderEmblem';

interface AccountRowProps {
  account: EmailAccount;
  emails: CheckedEmail[];
  isAdmin: boolean;
  onSync: (account: EmailAccount) => void;
  onReconnect?: (account: EmailAccount) => void;
  onRequestRemove: (account: EmailAccount) => void;
  onSelectEmail: (email: CheckedEmail) => void;
}

const CARD_TINTS = [
  'bg-[#FDF2F2] border-[#F9DADA]', // soft rose
  'bg-[#F5F3FF] border-[#E4DFFE]', // soft violet
  'bg-[#F0F9FF] border-[#D5EEFE]', // soft sky
  'bg-[#ECFDF5] border-[#CBEFE0]', // soft mint
  'bg-[#FFFBEB] border-[#FDECC8]', // soft amber
];

function formatTimeAndDate(iso: string): { time: string; date: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { time: '--:--:--', date: '' };
  }
  const time = d.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const date = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return { time, date };
}

export const AccountRow: React.FC<AccountRowProps> = ({
  account,
  emails,
  isAdmin,
  onSync,
  onReconnect,
  onRequestRemove,
  onSelectEmail,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);

  const inboxCount = emails.filter((e) => e.placement === 'inbox').length;
  const spamCount = emails.filter((e) => e.placement === 'spam').length;

  const scrollStrip = (direction: 'left' | 'right') => {
    if (!scrollRef.current) return;
    const delta = direction === 'left' ? -320 : 320;
    scrollRef.current.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(account.email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback copy
      const input = document.createElement('input');
      input.value = account.email;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <section
      aria-label={`Mailbox for ${account.email}`}
      className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col lg:flex-row"
    >
      {/* Left Account Identity Column */}
      <div className="lg:w-[280px] shrink-0 bg-slate-50/90 border-b lg:border-b-0 lg:border-r border-slate-200 p-5 flex flex-col justify-between gap-4">
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left gap-2.5">
          <div className="flex items-center gap-3 w-full justify-center lg:justify-start">
            <ProviderEmblem provider={account.provider} size={36} />
            <div className="min-w-0 text-left">
              <div className="text-sm font-semibold text-slate-900 truncate" title={account.email}>
                {account.email}
              </div>
              <div className="text-xs text-slate-500 capitalize">
                {account.provider === 'custom' ? 'Custom IMAP' : account.provider}
                {' · '}
                {account.authMethod === 'google-oauth' ? 'Synced Feed' : 'Live IMAP'}
              </div>
            </div>
          </div>

          {/* Unboxed tabular summary metadata */}
          <div className="flex items-center gap-2 text-xs font-medium text-slate-600 tabular-nums pt-1">
            <span className="text-emerald-700">{inboxCount} Inbox</span>
            <span aria-hidden="true" className="text-slate-300">·</span>
            <span className="text-rose-700">{spamCount} Spam</span>
            {account.lastSyncedAt && (
              <>
                <span aria-hidden="true" className="text-slate-300">·</span>
                <span className="font-mono text-[11px] text-slate-500">
                  {formatTimeAndDate(account.lastSyncedAt).time}
                </span>
              </>
            )}
          </div>

          {account.errorMessage && (
            <div className="w-full flex items-start gap-1.5 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2 text-left">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span className="line-clamp-2">{account.errorMessage}</span>
            </div>
          )}
        </div>

        {/* Account Controls: Public gets Copy Email; Admin also gets Check/Remove */}
        <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2 pt-2 border-t border-slate-200/80">
          <button
            type="button"
            onClick={handleCopyEmail}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
              copied
                ? 'bg-emerald-600 border-emerald-600 text-white'
                : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-100'
            }`}
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied!' : 'Copy Email'}
          </button>

          {isAdmin && (
            <>
              {account.status === 'needs-reconnect' && onReconnect ? (
                <button
                  type="button"
                  onClick={() => onReconnect(account)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Reconnect
                </button>
              ) : account.authMethod === 'google-oauth' ? (
                <button
                  type="button"
                  onClick={() => onSync(account)}
                  disabled={account.status === 'syncing'}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${account.status === 'syncing' ? 'animate-spin' : ''}`}
                  />
                  Sync
                </button>
              ) : null}

              <button
                type="button"
                onClick={() => onRequestRemove(account)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors whitespace-nowrap"
                title="Remove mailbox (Admin only)"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Right Horizontal Email Cards Strip */}
      <div className="flex-1 min-w-0 p-4 flex flex-col justify-center relative">
        {account.status === 'syncing' && emails.length === 0 ? (
          <div className="flex gap-3 overflow-hidden">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="w-[248px] shrink-0 h-[168px] rounded-xl bg-slate-100 border border-slate-200 animate-pulse p-4 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="h-4 w-2/3 bg-slate-200 rounded" />
                  <div className="h-3 w-4/5 bg-slate-200 rounded" />
                  <div className="h-8 w-full bg-slate-200 rounded mt-2" />
                </div>
                <div className="h-7 w-20 bg-slate-200 rounded mx-auto" />
              </div>
            ))}
          </div>
        ) : emails.length === 0 ? (
          <div className="py-8 px-4 text-center text-sm text-slate-500">
            No matching emails found in Inbox or Spam yet. Send a test email to{' '}
            <span className="font-mono text-slate-700">{account.email}</span> to check placement.
          </div>
        ) : (
          <div className="relative group">
            <div
              ref={scrollRef}
              className="mail-strip-scroll flex gap-3 overflow-x-auto pb-2.5 pt-0.5 scroll-smooth"
            >
              {emails.map((mail, idx) => {
                const tintClass = CARD_TINTS[idx % CARD_TINTS.length];
                const { time, date } = formatTimeAndDate(mail.timestamp);
                const isSpam = mail.placement === 'spam';

                return (
                  <button
                    key={mail.id}
                    type="button"
                    onClick={() => onSelectEmail(mail)}
                    className={`w-[248px] shrink-0 text-left rounded-xl border p-4 flex flex-col justify-between gap-3 transition-transform duration-150 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-blue-600 ${tintClass}`}
                  >
                    <div className="space-y-1 min-w-0 w-full">
                      <div
                        className="text-sm font-semibold text-slate-900 truncate"
                        title={mail.senderName}
                      >
                        {mail.senderName}
                      </div>
                      <div
                        className="text-xs text-slate-600 truncate"
                        title={mail.senderEmail}
                      >
                        {mail.senderEmail}
                      </div>
                      <div
                        className="text-[13px] font-medium text-slate-800 line-clamp-2 leading-snug pt-1 min-h-[38px]"
                        title={mail.subject}
                      >
                        {mail.subject}
                      </div>
                      <div className="pt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600">
                        <span>{time}</span>
                        <span>{date}</span>
                      </div>
                    </div>

                    <div className="pt-1 flex justify-center">
                      {isSpam ? (
                        <span className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-semibold bg-rose-600 text-white shadow-xs">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          Spam
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-md text-xs font-semibold bg-emerald-600 text-white shadow-xs">
                          <Inbox className="w-3.5 h-3.5" />
                          Inbox
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {emails.length > 3 && (
              <>
                <button
                  type="button"
                  onClick={() => scrollStrip('left')}
                  aria-label="Scroll left"
                  className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full bg-white/95 border border-slate-300 shadow-sm text-slate-700 hover:text-slate-900 hover:bg-white absolute left-1 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollStrip('right')}
                  aria-label="Scroll right"
                  className="hidden sm:flex items-center justify-center w-8 h-8 rounded-full bg-white/95 border border-slate-300 shadow-sm text-slate-700 hover:text-slate-900 hover:bg-white absolute right-1 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
