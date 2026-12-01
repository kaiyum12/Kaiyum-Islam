import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  Camera,
  RefreshCw,
  Plus,
  Lock,
  Unlock,
  ArrowUp,
  Inbox,
  ShieldAlert,
  MailCheck,
  AlertCircle,
  CheckCircle2,
  Radio,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import type {
  CheckedEmail,
  EmailAccount,
  EmailProvider,
  PublicFeedResponse,
} from './types/inbox';
import {
  getAccessTokenForEmail,
  googleSignIn,
  logout as firebaseLogout,
  removeGoogleSession,
} from './services/gmailAuth';
import { fetchGmailInboxAndSpam } from './services/gmailApi';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { AccountRow } from './components/AccountRow';
import { ImapConnectModal } from './components/ImapConnectModal';
import { EmailDetailModal } from './components/EmailDetailModal';
import { ConfirmRemoveModal } from './components/ConfirmRemoveModal';
import { AdminAuthModal } from './components/AdminAuthModal';

type ProviderFilter = 'all' | EmailProvider;
type PlacementFilter = 'all' | 'inbox' | 'spam';

const PROVIDER_TABS: Array<{ id: ProviderFilter; label: string }> = [
  { id: 'all', label: 'Show All' },
  { id: 'gmail', label: 'Gmail' },
  { id: 'yahoo', label: 'Yahoo' },
  { id: 'zoho', label: 'Zoho' },
  { id: 'yandex', label: 'Yandex' },
  { id: 'aol', label: 'Aol' },
];

const AUTO_REFRESH_INTERVAL_MS = 15_000;

export default function App() {
  const [accounts, setAccounts] = useState<EmailAccount[]>([]);
  const [emailsByAccount, setEmailsByAccount] = useState<Record<string, CheckedEmail[]>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>('all');
  const [placementFilter, setPlacementFilter] = useState<PlacementFilter>('all');

  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isLoggingInGoogle, setIsLoggingInGoogle] = useState(false);

  // Admin state (token kept strictly in memory)
  const adminTokenRef = useRef<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminAuthMode, setAdminAuthMode] = useState<'env' | 'claimed' | 'unclaimed'>('unclaimed');
  const [adminEmailHint, setAdminEmailHint] = useState('kaiyumislam25@gmail.com');
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);

  const [isImapModalOpen, setIsImapModalOpen] = useState(false);
  const [selectedEmail, setSelectedEmail] = useState<CheckedEmail | null>(null);
  const [accountToRemove, setAccountToRemove] = useState<EmailAccount | null>(null);
  const [bannerNotice, setBannerNotice] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);

  const boardRef = useRef<HTMLDivElement>(null);

  const loadAdminStatus = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (adminTokenRef.current) {
        headers.Authorization = `Bearer ${adminTokenRef.current}`;
      }
      const res = await fetch('/api/admin/status', { headers });
      if (!res.ok) return;
      const data = (await res.json()) as {
        mode: 'env' | 'claimed' | 'unclaimed';
        isAdmin: boolean;
        adminEmailHint?: string;
      };
      setAdminAuthMode(data.mode);
      setIsAdmin(data.isAdmin);
      if (!data.isAdmin) {
        adminTokenRef.current = null;
      }
      if (data.adminEmailHint) {
        setAdminEmailHint(data.adminEmailHint);
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  const fetchPublicFeed = useCallback(async (forceRefresh = false) => {
    setIsRefreshing(true);
    try {
      const res = await fetch(forceRefresh ? '/api/public/refresh' : '/api/public/feed', {
        method: forceRefresh ? 'POST' : 'GET',
      });
      if (!res.ok) return;
      const data = (await res.json()) as PublicFeedResponse;
      setAccounts(data.accounts);
      setEmailsByAccount(data.emailsByAccount);
      setLastUpdatedAt(data.serverTime);
    } catch {
      // Keep last known feed on transient failure
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  // Initial load
  useEffect(() => {
    loadAdminStatus();
    fetchPublicFeed(false);
  }, [loadAdminStatus, fetchPublicFeed]);

  // Live auto-refresh polling for public and admin viewers
  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      fetchPublicFeed(false);
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [autoRefresh, fetchPublicFeed]);

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 300);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Admin auth handlers
  const handleClaimAdminPassword = async (password: string) => {
    const res = await fetch('/api/admin/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = (await res.json()) as { token?: string; mode?: 'claimed'; error?: string };
    if (!res.ok || !data.token) {
      throw new Error(data.error || 'Could not claim Admin password.');
    }
    adminTokenRef.current = data.token;
    setAdminAuthMode('claimed');
    setIsAdmin(true);
    setBannerNotice({
      type: 'success',
      text: 'Admin lock claimed and unlocked. You can now connect or remove mailboxes.',
    });
  };

  const handleLoginAdminPassword = async (password: string) => {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    const data = (await res.json()) as { token?: string; error?: string };
    if (!res.ok || !data.token) {
      throw new Error(data.error || 'Invalid Admin password.');
    }
    adminTokenRef.current = data.token;
    setIsAdmin(true);
    setBannerNotice({ type: 'success', text: 'Admin controls unlocked.' });
  };

  const handleLoginAdminGoogle = async () => {
    const result = await googleSignIn(true);
    if (!result) throw new Error('Google sign-in was cancelled.');
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ firebaseIdToken: result.idToken }),
    });
    const data = (await res.json()) as { token?: string; error?: string };
    if (!res.ok || !data.token) {
      throw new Error(data.error || 'This Google account is not authorized as Admin.');
    }
    adminTokenRef.current = data.token;
    setIsAdmin(true);
    setBannerNotice({ type: 'success', text: `Unlocked Admin mode as ${result.email}.` });
  };

  const handleLockAdmin = async () => {
    adminTokenRef.current = null;
    setIsAdmin(false);
    await firebaseLogout().catch(() => {});
    setBannerNotice({
      type: 'success',
      text: 'Admin locked. Switched back to Public read-only live view.',
    });
  };

  // Admin: connect Google OAuth Gmail and publish snapshot to shared server feed
  const syncGoogleAccountToServer = useCallback(
    async (account: EmailAccount, accessToken: string) => {
      if (!adminTokenRef.current) return;
      const messages = await fetchGmailInboxAndSpam(accessToken, account.id, account.email);
      const updatedAccount: EmailAccount = {
        ...account,
        status: 'connected',
        lastSyncedAt: new Date().toISOString(),
      };
      await fetch('/api/admin/google-snapshot', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminTokenRef.current}`,
        },
        body: JSON.stringify({ account: updatedAccount, messages }),
      });
      await fetchPublicFeed(false);
    },
    [fetchPublicFeed]
  );

  const handleAdminConnectGoogle = async () => {
    if (!isAdmin || !adminTokenRef.current) {
      setIsAdminModalOpen(true);
      return;
    }
    setBannerNotice(null);
    setIsLoggingInGoogle(true);
    try {
      const result = await googleSignIn(true);
      if (!result || !result.email) return;
      const accountId = `google_${result.email.toLowerCase()}`;
      const account: EmailAccount = {
        id: accountId,
        email: result.email.toLowerCase(),
        provider: 'gmail',
        authMethod: 'google-oauth',
        displayName: result.user.displayName || undefined,
        connectedAt: new Date().toISOString(),
        status: 'connected',
      };
      await syncGoogleAccountToServer(account, result.accessToken);
      setBannerNotice({
        type: 'success',
        text: `Connected ${account.email} and published live feed to public board.`,
      });
    } catch (err: unknown) {
      const rawMessage = err instanceof Error ? err.message : 'Google sign-in failed.';
      const lower = rawMessage.toLowerCase();
      if (lower.includes('access_denied') || lower.includes('popup-closed') || lower.includes('cancelled')) {
        setBannerNotice({
          type: 'error',
          text: 'Google blocked OAuth sign-in for that account (Testing mode). Connect it right away using Add IMAP (Gmail App Password) for 24/7 public live updates.',
        });
      } else {
        setBannerNotice({ type: 'error', text: rawMessage });
      }
    } finally {
      setIsLoggingInGoogle(false);
    }
  };

  const handleAdminConnectImap = async (payload: {
    provider: EmailProvider;
    email: string;
    password: string;
    host?: string;
    port?: number;
  }) => {
    if (!adminTokenRef.current) {
      throw new Error('Admin session expired. Please unlock Admin controls again.');
    }
    setBannerNotice(null);
    const res = await fetch('/api/admin/imap/accounts', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminTokenRef.current}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      account?: EmailAccount;
      messages?: CheckedEmail[];
      error?: string;
    };
    if (!res.ok || !data.account) {
      throw new Error(data.error || 'Failed to connect IMAP mailbox.');
    }
    await fetchPublicFeed(false);
    setBannerNotice({
      type: 'success',
      text: `Published ${data.account.email} (${(data.messages || []).length} messages loaded) to the public board.`,
    });
  };

  const handleSyncSingleAccount = async (account: EmailAccount) => {
    if (account.authMethod === 'google-oauth') {
      const token = getAccessTokenForEmail(account.email);
      if (!token) {
        await handleAdminConnectGoogle();
        return;
      }
      await syncGoogleAccountToServer(account, token);
    } else {
      await fetchPublicFeed(true);
    }
  };

  const confirmRemoveAccount = async () => {
    if (!accountToRemove || !adminTokenRef.current) return;
    const target = accountToRemove;
    setAccountToRemove(null);

    try {
      const res = await fetch(`/api/admin/accounts/${encodeURIComponent(target.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminTokenRef.current}` },
      });
      if (!res.ok) {
        const errData = (await res.json()) as { error?: string };
        setBannerNotice({ type: 'error', text: errData.error || 'Could not remove account.' });
        return;
      }
      if (target.authMethod === 'google-oauth') {
        removeGoogleSession(target.email);
      }
      await fetchPublicFeed(false);
      setBannerNotice({ type: 'success', text: `Removed ${target.email} from public board.` });
    } catch {
      setBannerNotice({ type: 'error', text: 'Failed to remove mailbox.' });
    }
  };

  const handleTakeScreenshot = async () => {
    if (!boardRef.current) return;
    setIsCapturing(true);
    try {
      const dataUrl = await toPng(boardRef.current, {
        backgroundColor: '#F4F6F9',
        pixelRatio: 2,
        cacheBust: true,
      });
      const link = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      link.download = `inbox-checker-${stamp}.png`;
      link.href = dataUrl;
      link.click();
      setBannerNotice({ type: 'success', text: 'Screenshot downloaded as PNG.' });
    } catch {
      setBannerNotice({ type: 'error', text: 'Could not generate screenshot.' });
    } finally {
      setIsCapturing(false);
    }
  };

  const visibleAccounts = useMemo(() => {
    return accounts.filter((acc) => {
      if (providerFilter !== 'all' && acc.provider !== providerFilter) return false;
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      if (acc.email.toLowerCase().includes(q)) return true;
      const msgs = emailsByAccount[acc.id] || [];
      return msgs.some(
        (m) =>
          m.senderName.toLowerCase().includes(q) ||
          m.senderEmail.toLowerCase().includes(q) ||
          m.subject.toLowerCase().includes(q)
      );
    });
  }, [accounts, providerFilter, searchQuery, emailsByAccount]);

  const getFilteredEmailsForAccount = useCallback(
    (accountId: string): CheckedEmail[] => {
      const list = emailsByAccount[accountId] || [];
      const q = searchQuery.trim().toLowerCase();
      return list.filter((mail) => {
        if (placementFilter !== 'all' && mail.placement !== placementFilter) {
          return false;
        }
        if (!q) return true;
        return (
          mail.senderName.toLowerCase().includes(q) ||
          mail.senderEmail.toLowerCase().includes(q) ||
          mail.subject.toLowerCase().includes(q) ||
          (mail.toEmail && mail.toEmail.toLowerCase().includes(q))
        );
      });
    },
    [emailsByAccount, placementFilter, searchQuery]
  );

  const summaryStats = useMemo(() => {
    let totalEmails = 0;
    let totalInbox = 0;
    let totalSpam = 0;
    for (const acc of visibleAccounts) {
      const msgs = getFilteredEmailsForAccount(acc.id);
      totalEmails += msgs.length;
      for (const m of msgs) {
        if (m.placement === 'spam') totalSpam++;
        else totalInbox++;
      }
    }
    const inboxRate = totalEmails > 0 ? Math.round((totalInbox / totalEmails) * 100) : 0;
    const spamRate = totalEmails > 0 ? Math.round((totalSpam / totalEmails) * 100) : 0;
    return { totalEmails, totalInbox, totalSpam, inboxRate, spamRate };
  }, [visibleAccounts, getFilteredEmailsForAccount]);

  const selectedEmailAccount = selectedEmail
    ? accounts.find((a) => a.id === selectedEmail.accountId)?.email
    : undefined;

  const formattedLastUpdate = lastUpdatedAt
    ? new Date(lastUpdatedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
    : '--:--:--';

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F9] text-slate-900">
      {/* Top Bar Contract: 3 clean zones */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#monitor"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
              <rect width="32" height="32" rx="8" fill="#0F172A" />
              <path
                d="M7 11.5L16 17.5L25 11.5M8.5 10H23.5C24.3284 10 25 10.6716 25 11.5V21.5C25 22.3284 24.3284 23 23.5 23H8.5C7.67157 23 7 22.3284 7 21.5V11.5C7 10.6716 7.67157 10 8.5 10Z"
                stroke="#38BDF8"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>InboxPulse</span>
          </a>

          {/* Zone 2: Single-line Nav Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#monitor"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Live Monitor
            </a>
            <a
              href="#accounts"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Mailboxes
            </a>
            <a
              href="#guide"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
          </nav>

          {/* Zone 3: Admin Lock Control */}
          <div className="flex items-center gap-3 shrink-0">
            {isAdmin ? (
              <button
                type="button"
                onClick={handleLockAdmin}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
              >
                <Unlock className="w-4 h-4 text-emerald-400" />
                Lock Admin
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsAdminModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Lock className="w-4 h-4 text-slate-500" />
                Admin
              </button>
            )}
          </div>
        </div>
      </header>

      <main id="monitor" className="flex-1 max-w-[1360px] w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Admin-Only Management Panel (Completely hidden from Public visitors) */}
        {isAdmin && (
          <section
            aria-label="Admin mailbox management"
            className="bg-slate-900 text-white rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs"
          >
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Unlock className="w-4 h-4 text-emerald-400" />
                <span>Admin Mode Active</span>
              </div>
              <p className="text-xs text-slate-300">
                Connect or remove mailboxes here. Public visitors can only copy email addresses and view live updates.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setIsImapModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Add Mailbox (IMAP / Gmail App Pass)
              </button>

              <GoogleSignInButton
                onClick={handleAdminConnectGoogle}
                disabled={isLoggingInGoogle}
                label={isLoggingInGoogle ? 'Connecting...' : 'Sync Gmail via Google'}
              />
            </div>
          </section>
        )}

        {/* Public Search & Filter Console */}
        <section className="max-w-4xl mx-auto bg-white border border-slate-200 rounded-xl shadow-xs p-6 sm:p-7 space-y-5">
          <div className="text-center space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Search Mail &amp; Live Placement Output
            </h1>
            <p className="text-sm text-slate-500">
              Copy any mailbox address below, send your test email, and watch live Inbox vs. Spam placement with sender, time, and subject.
            </p>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by sender name, email address, or subject..."
              aria-label="Search mail"
              className="w-full pl-10 pr-4 py-3 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
          </div>

          {/* Interactive Provider Filter Tabs */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {PROVIDER_TABS.map((tab) => {
              const active = providerFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setProviderFilter(tab.id)}
                  className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Public Action Bar: Placement Filter + Live Auto-Refresh + Manual Refresh + Take Screenshot */}
          <div className="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: 'All Mail' },
                  { id: 'inbox', label: 'Inbox Only' },
                  { id: 'spam', label: 'Spam Only' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setPlacementFilter(opt.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    placementFilter === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setAutoRefresh((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  autoRefresh
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-slate-50 border-slate-200 text-slate-600'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                {autoRefresh ? 'Live Auto-Update: On (15s)' : 'Auto-Update: Paused'}
              </button>

              <button
                type="button"
                onClick={() => fetchPublicFeed(true)}
                disabled={isRefreshing}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                Refresh
              </button>

              {accounts.length > 0 && (
                <button
                  type="button"
                  onClick={handleTakeScreenshot}
                  disabled={isCapturing}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors whitespace-nowrap"
                >
                  <Camera className="w-4 h-4" />
                  {isCapturing ? 'Saving...' : 'Take Screenshot'}
                </button>
              )}
            </div>
          </div>
        </section>

        {bannerNotice && (
          <div
            role="status"
            className={`max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm ${
              bannerNotice.type === 'error'
                ? 'bg-rose-50 border-rose-200 text-rose-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <div className="flex items-start gap-2 flex-1 min-w-[240px]">
              {bannerNotice.type === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{bannerNotice.text}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {bannerNotice.type === 'error' && isAdmin && (
                <button
                  type="button"
                  onClick={() => setIsImapModalOpen(true)}
                  className="px-3 py-1.5 text-xs font-semibold bg-white border border-rose-300 text-rose-800 rounded-lg hover:bg-rose-100 transition-colors"
                >
                  Connect via App Password
                </button>
              )}
              <button
                type="button"
                onClick={() => setBannerNotice(null)}
                className="text-xs font-semibold underline hover:no-underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* 4-Column Tabular Summary Strip */}
        {accounts.length > 0 && (
          <section className="bg-white border border-slate-200 rounded-xl shadow-xs grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
            <div className="p-4 sm:px-6 flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500">Active Mailboxes</div>
                <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                  {visibleAccounts.length}
                </div>
              </div>
              <MailCheck className="w-5 h-5 text-slate-400" />
            </div>

            <div className="p-4 sm:px-6 flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500">Last Live Sync</div>
                <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-0.5">
                  {formattedLastUpdate}
                </div>
              </div>
              <RefreshCw className="w-5 h-5 text-slate-400" />
            </div>

            <div className="p-4 sm:px-6 flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500">Landed in Inbox</div>
                <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-0.5">
                  {summaryStats.totalInbox}
                  <span className="text-xs font-normal text-slate-500 ml-1.5">
                    ({summaryStats.inboxRate}%)
                  </span>
                </div>
              </div>
              <Inbox className="w-5 h-5 text-emerald-600" />
            </div>

            <div className="p-4 sm:px-6 flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-slate-500">Landed in Spam</div>
                <div className="text-2xl font-bold text-rose-700 font-mono tabular-nums mt-0.5">
                  {summaryStats.totalSpam}
                  <span className="text-xs font-normal text-slate-500 ml-1.5">
                    ({summaryStats.spamRate}%)
                  </span>
                </div>
              </div>
              <ShieldAlert className="w-5 h-5 text-rose-600" />
            </div>
          </section>
        )}

        {/* Main Inbox Checker Results Board */}
        <div id="accounts" ref={boardRef} className="space-y-4">
          {accounts.length === 0 ? (
            <section className="bg-white border border-slate-200 rounded-xl shadow-xs p-8 sm:p-12 text-center max-w-3xl mx-auto space-y-5">
              <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center mx-auto">
                <MailCheck className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h2 className="text-xl font-bold text-slate-900">
                  {isAdmin ? 'Connect Seed Mailboxes for Public Viewing' : 'No Mailboxes Published Yet'}
                </h2>
                <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                  {isAdmin
                    ? 'Add Gmail (App Password), Yahoo, Zoho, Yandex, or AOL accounts now. Every account you connect appears on this board for visitors to copy and monitor live.'
                    : 'Mailboxes are managed by the site Admin. Once the Admin connects seed emails, you can copy any email address here and watch live Inbox vs. Spam results.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                {isAdmin ? (
                  <button
                    type="button"
                    onClick={() => setIsImapModalOpen(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    Add First Mailbox
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAdminModalOpen(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
                  >
                    <Lock className="w-4 h-4" />
                    Unlock Admin Controls
                  </button>
                )}
              </div>
            </section>
          ) : visibleAccounts.length === 0 ? (
            <section className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700">
                No mailboxes match your current provider filter or search query.
              </p>
              <button
                type="button"
                onClick={() => {
                  setProviderFilter('all');
                  setPlacementFilter('all');
                  setSearchQuery('');
                }}
                className="px-4 py-2 text-xs font-semibold text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100 transition-colors"
              >
                Reset Filters
              </button>
            </section>
          ) : (
            visibleAccounts.map((acc) => (
              <AccountRow
                key={acc.id}
                account={acc}
                emails={getFilteredEmailsForAccount(acc.id)}
                isAdmin={isAdmin}
                onSync={handleSyncSingleAccount}
                onReconnect={handleAdminConnectGoogle}
                onRequestRemove={(target) => setAccountToRemove(target)}
                onSelectEmail={(mail) => setSelectedEmail(mail)}
              />
            ))
          )}
        </div>

        {/* Concise How It Works Section */}
        <section
          id="guide"
          className="bg-white border border-slate-200 rounded-xl shadow-xs p-6 sm:p-7 space-y-4"
        >
          <div className="border-b border-slate-200 pb-4">
            <h2 className="text-base font-bold text-slate-900">
              How Public Live Checking Works
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Admin-locked mailbox configuration with instant public email copy and live placement tracking
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
            <div className="space-y-1.5">
              <h3 className="font-semibold text-slate-900">01. Copy Seed Email</h3>
              <p className="text-slate-600 text-xs leading-relaxed">
                Public visitors click Copy Email on any listed Gmail, Yahoo, Zoho, Yandex, or AOL mailbox and send their campaign or test email.
              </p>
            </div>

            <div className="space-y-1.5">
              <h3 className="font-semibold text-slate-900">02. Watch Live Updates</h3>
              <p className="text-slate-600 text-xs leading-relaxed">
                The dashboard refreshes automatically every 15 seconds to show incoming sender, timestamp, subject, and whether it landed in Inbox or Spam.
              </p>
            </div>

            <div className="space-y-1.5">
              <h3 className="font-semibold text-slate-900">03. Admin-Locked Control</h3>
              <p className="text-slate-600 text-xs leading-relaxed">
                Connecting new mailboxes or removing existing ones is protected behind the Admin Lock so public users cannot alter your seed list.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white mt-12">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>InboxPulse · Public Live Inbox &amp; Spam Placement Checker</span>
          <span>Mailbox management locked to Admin · Live read-only output</span>
        </div>
      </footer>

      {showScrollTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Scroll to top"
          className="fixed bottom-6 right-6 z-40 w-10 h-10 rounded-full bg-blue-600 text-white shadow-md hover:bg-blue-700 flex items-center justify-center transition-colors"
        >
          <ArrowUp className="w-5 h-5" />
        </button>
      )}

      <AdminAuthModal
        isOpen={isAdminModalOpen}
        mode={adminAuthMode}
        adminEmailHint={adminEmailHint}
        onClose={() => setIsAdminModalOpen(false)}
        onClaimPassword={handleClaimAdminPassword}
        onLoginPassword={handleLoginAdminPassword}
        onLoginGoogle={handleLoginAdminGoogle}
      />

      <ImapConnectModal
        isOpen={isImapModalOpen}
        onClose={() => setIsImapModalOpen(false)}
        onConnect={handleAdminConnectImap}
      />

      <EmailDetailModal
        email={selectedEmail}
        accountEmail={selectedEmailAccount}
        onClose={() => setSelectedEmail(null)}
      />

      <ConfirmRemoveModal
        accountEmail={accountToRemove?.email || null}
        onCancel={() => setAccountToRemove(null)}
        onConfirm={confirmRemoveAccount}
      />
    </div>
  );
}
