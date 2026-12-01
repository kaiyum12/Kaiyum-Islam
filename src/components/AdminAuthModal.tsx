import React, { useState } from 'react';
import { Lock, X, ShieldCheck, AlertCircle, Loader2 } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';

interface AdminAuthModalProps {
  isOpen: boolean;
  mode: 'env' | 'claimed' | 'unclaimed';
  adminEmailHint: string;
  onClose: () => void;
  onClaimPassword: (password: string) => Promise<void>;
  onLoginPassword: (password: string) => Promise<void>;
  onLoginGoogle: () => Promise<void>;
}

export const AdminAuthModal: React.FC<AdminAuthModalProps> = ({
  isOpen,
  mode,
  adminEmailHint,
  onClose,
  onClaimPassword,
  onLoginPassword,
  onLoginGoogle,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const isClaimFlow = mode === 'unclaimed';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isClaimFlow) {
      if (password.length < 6) {
        setError('Admin password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setLoading(true);
      try {
        await onClaimPassword(password);
        setPassword('');
        setConfirmPassword('');
        onClose();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Unable to set Admin password.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!password) {
      setError('Please enter the Admin password.');
      return;
    }

    setLoading(true);
    try {
      await onLoginPassword(password);
      setPassword('');
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid Admin password.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAdmin = async () => {
    setError(null);
    setLoading(true);
    try {
      await onLoginGoogle();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Google Admin verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-auth-title"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center">
              {isClaimFlow ? <ShieldCheck className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
            </div>
            <h2 id="admin-auth-title" className="text-base font-semibold text-slate-900">
              {isClaimFlow ? 'Set Up Admin Lock' : 'Unlock Admin Controls'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <p className="text-xs text-slate-600 leading-relaxed">
            {isClaimFlow
              ? 'Connecting and removing mailboxes is locked for Admin only. Create an Admin password now so public visitors can only copy email addresses and view live updates.'
              : 'Enter your Admin password or verify with your owner Google account to add or remove connected mailboxes.'}
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-password" className="block text-sm font-medium text-slate-700 mb-1.5">
                {isClaimFlow ? 'Create Admin Password' : 'Admin Password'}
              </label>
              <input
                id="admin-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isClaimFlow ? 'At least 6 characters' : 'Enter Admin password'}
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {isClaimFlow && (
              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="block text-sm font-medium text-slate-700 mb-1.5"
                >
                  Confirm Admin Password
                </label>
                <input
                  id="admin-confirm-password"
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter Admin password"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {isClaimFlow ? 'Claim & Unlock Admin' : 'Unlock with Password'}
            </button>
          </form>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-slate-200" />
            <span className="shrink mx-3 text-xs text-slate-400">or owner verification</span>
            <div className="flex-grow border-t border-slate-200" />
          </div>

          <div className="flex flex-col items-center gap-2">
            <GoogleSignInButton
              onClick={handleGoogleAdmin}
              disabled={loading}
              label="Sign in as Admin with Google"
            />
            <span className="text-[11px] text-slate-500">
              Authorized owner: <span className="font-mono">{adminEmailHint}</span>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
