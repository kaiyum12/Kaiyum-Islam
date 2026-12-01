import React, { useState } from 'react';
import { X, Lock, AlertCircle, Loader2 } from 'lucide-react';
import { PROVIDER_PRESETS, type EmailProvider } from '../types/inbox';
import { ProviderEmblem } from './ProviderEmblem';

interface ImapConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConnect: (payload: {
    provider: EmailProvider;
    email: string;
    password: string;
    host?: string;
    port?: number;
  }) => Promise<void>;
}

const PROVIDER_OPTIONS: Array<{ id: EmailProvider; label: string }> = [
  { id: 'gmail', label: 'Gmail (App Pass)' },
  { id: 'yahoo', label: 'Yahoo' },
  { id: 'zoho', label: 'Zoho' },
  { id: 'yandex', label: 'Yandex' },
  { id: 'aol', label: 'AOL' },
  { id: 'custom', label: 'Custom IMAP' },
];

export const ImapConnectModal: React.FC<ImapConnectModalProps> = ({
  isOpen,
  onClose,
  onConnect,
}) => {
  const [provider, setProvider] = useState<EmailProvider>('gmail');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [customHost, setCustomHost] = useState('');
  const [customPort, setCustomPort] = useState('993');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const preset = provider !== 'custom' ? PROVIDER_PRESETS[provider] : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Email address and app password are required.');
      return;
    }
    if (provider === 'custom' && !customHost.trim()) {
      setError('Please enter your IMAP server hostname.');
      return;
    }

    setSubmitting(true);
    try {
      await onConnect({
        provider,
        email: email.trim(),
        password,
        host: provider === 'custom' ? customHost.trim() : undefined,
        port: provider === 'custom' ? Number(customPort) || 993 : undefined,
      });
      setEmail('');
      setPassword('');
      setCustomHost('');
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to connect to mailbox.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="imap-modal-title"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="imap-modal-title" className="text-lg font-semibold text-slate-900">
            Connect Email Account (IMAP)
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Mail Provider
            </label>
            <div className="grid grid-cols-3 gap-2">
              {PROVIDER_OPTIONS.map((opt) => {
                const active = provider === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setProvider(opt.id);
                      setError(null);
                    }}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'border-blue-600 bg-blue-50 text-blue-700'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <ProviderEmblem provider={opt.id} size={20} />
                    <span className="truncate">{opt.label}</span>
                  </button>
                );
              })}
            </div>
            {preset && (
              <div className="mt-2.5 space-y-1.5">
                <p className="text-xs text-slate-500">
                  Server: <span className="font-mono">{preset.host}:{preset.port}</span> · {preset.helpText}
                </p>
                {provider === 'gmail' && (
                  <p className="text-xs text-blue-700 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 leading-relaxed">
                    Works with any Gmail account (no Google OAuth verification needed). Enable 2-Step Verification on your Google Account, create a 16-character App Password under Security → App passwords, and paste it below.
                  </p>
                )}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="imap-email" className="block text-sm font-medium text-slate-700 mb-1.5">
              Email Address
            </label>
            <input
              id="imap-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="imap-password" className="block text-sm font-medium text-slate-700 mb-1.5">
              App Password / IMAP Password
            </label>
            <input
              id="imap-password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter 16-char App Password"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          {provider === 'custom' && (
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label htmlFor="imap-host" className="block text-sm font-medium text-slate-700 mb-1.5">
                  IMAP Hostname
                </label>
                <input
                  id="imap-host"
                  type="text"
                  required
                  value={customHost}
                  onChange={(e) => setCustomHost(e.target.value)}
                  placeholder="imap.yourdomain.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="imap-port" className="block text-sm font-medium text-slate-700 mb-1.5">
                  Port
                </label>
                <input
                  id="imap-port"
                  type="number"
                  required
                  value={customPort}
                  onChange={(e) => setCustomPort(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          )}

          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
            <Lock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <span>
              Credentials are transmitted over TLS and kept strictly in active server session memory to read Inbox and Spam folders. Nothing is stored in browser storage.
            </span>
          </div>

          {error && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {submitting ? 'Connecting...' : 'Verify & Check Inbox'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
