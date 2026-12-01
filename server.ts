import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { Request, Response, NextFunction } from 'express';
import dotenv from 'dotenv';
import { ImapFlow } from 'imapflow';
import type { CheckedEmail, EmailAccount, EmailProvider } from './src/types/inbox.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Ephemeral in-memory fallback signing key if SESSION_SECRET is not provided in env
const SIGNING_KEY = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ADMIN_OWNER_EMAIL = 'kaiyumislam25@gmail.com';
const ADMIN_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const IMAP_CACHE_TTL_MS = 15 * 1000;
const MANUAL_REFRESH_MIN_GAP_MS = 5 * 1000;

let firebaseWebApiKey = '';
try {
  const fbConfigRaw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
  const fbConfig = JSON.parse(fbConfigRaw) as { apiKey?: string };
  firebaseWebApiKey = fbConfig.apiKey || '';
} catch {
  firebaseWebApiKey = '';
}

const PROVIDER_IMAP_HOSTS: Record<Exclude<EmailProvider, 'custom'>, { host: string; port: number }> = {
  gmail: { host: 'imap.gmail.com', port: 993 },
  yahoo: { host: 'imap.mail.yahoo.com', port: 993 },
  zoho: { host: 'imap.zoho.com', port: 993 },
  yandex: { host: 'imap.yandex.com', port: 993 },
  aol: { host: 'imap.aol.com', port: 993 },
};

interface StoredImapAccount {
  id: string;
  email: string;
  provider: EmailProvider;
  host: string;
  port: number;
  password: string;
  connectedAt: string;
  lastSyncedAt?: string;
  lastSyncedMs: number;
  status: EmailAccount['status'];
  errorMessage?: string;
  cachedMessages: CheckedEmail[];
}

// Shared public mailbox store managed exclusively by Admin
const imapAccounts = new Map<string, StoredImapAccount>();
const googleSnapshots = new Map<string, { account: EmailAccount; messages: CheckedEmail[] }>();
const inFlightSyncs = new Map<string, Promise<void>>();

// Claimed first-run admin credential (used only when process.env.ADMIN_PASSCODE is unset)
let claimedAdminCredential: { salt: string; hash: string } | null = null;

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function getAdminAuthMode(): 'env' | 'claimed' | 'unclaimed' {
  if (getEnvAdminPasscode().length > 0) return 'env';
  if (claimedAdminCredential) return 'claimed';
  return 'unclaimed';
}

function constantTimeMatchString(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function verifyPasswordAgainstClaimed(password: string, cred: { salt: string; hash: string }): boolean {
  const derived = crypto.scryptSync(password, cred.salt, 64).toString('hex');
  const bufA = Buffer.from(derived, 'hex');
  const bufB = Buffer.from(cred.hash, 'hex');
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function signAdminToken(subject: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      sub: subject,
      exp: Date.now() + ADMIN_TOKEN_TTL_MS,
    })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string): { sub: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SIGNING_KEY).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      sub?: string;
      exp?: number;
    };
    if (decoded.role !== 'admin' || typeof decoded.exp !== 'number' || Date.now() > decoded.exp) {
      return null;
    }
    return { sub: decoded.sub || 'admin' };
  } catch {
    return null;
  }
}

interface AdminRequest extends Request {
  adminSub?: string;
}

function requireAdmin(req: AdminRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const verified = verifyAdminToken(token);
  if (!verified) {
    res.status(403).json({ error: 'Admin session expired or unauthorized.' });
    return;
  }
  req.adminSub = verified.sub;
  next();
}

async function verifyFirebaseIdToken(idToken: string): Promise<{ email: string } | null> {
  if (!firebaseWebApiKey) return null;
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseWebApiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    users?: Array<{ email?: string; emailVerified?: boolean }>;
  };
  const user = data.users?.[0];
  if (!user?.email || !user.emailVerified) return null;
  return { email: user.email.toLowerCase() };
}

function isPrivateOrReservedIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const octets = ip.split('.').map(Number);
    if (octets.length !== 4) return true;
    const [a, b] = octets;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (
      normalized === '::1' ||
      normalized === '::' ||
      normalized.startsWith('fe80:') ||
      normalized.startsWith('fc') ||
      normalized.startsWith('fd') ||
      normalized.startsWith('::ffff:127.') ||
      normalized.startsWith('::ffff:10.') ||
      normalized.startsWith('::ffff:192.168.') ||
      normalized.startsWith('::ffff:169.254.')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

async function validateImapTarget(host: string, port: number): Promise<void> {
  if (!Number.isInteger(port) || (port !== 993 && port !== 143)) {
    throw new Error('Only standard IMAP ports 993 (SSL/TLS) or 143 are supported.');
  }
  const cleanHost = host.trim().toLowerCase();
  if (
    !cleanHost ||
    cleanHost.length > 253 ||
    cleanHost === 'localhost' ||
    cleanHost.endsWith('.local') ||
    cleanHost.endsWith('.internal') ||
    !/^[a-z0-9.-]+$/.test(cleanHost)
  ) {
    throw new Error('Invalid IMAP hostname.');
  }
  if (net.isIP(cleanHost)) {
    if (isPrivateOrReservedIp(cleanHost)) {
      throw new Error('Private or loopback IMAP hosts are not permitted.');
    }
    return;
  }
  const resolved = await dns.lookup(cleanHost, { all: true });
  if (!resolved.length) {
    throw new Error('Could not resolve IMAP hostname.');
  }
  for (const entry of resolved) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error('IMAP host resolves to a restricted network address.');
    }
  }
}

function toPublicAccount(acc: StoredImapAccount): EmailAccount {
  return {
    id: acc.id,
    email: acc.email,
    provider: acc.provider,
    authMethod: 'imap',
    connectedAt: acc.connectedAt,
    lastSyncedAt: acc.lastSyncedAt,
    status: acc.status,
    errorMessage: acc.errorMessage,
  };
}

async function fetchImapInboxAndSpam(account: StoredImapAccount): Promise<CheckedEmail[]> {
  const client = new ImapFlow({
    host: account.host,
    port: account.port,
    secure: account.port === 993,
    auth: {
      user: account.email,
      pass: account.password,
    },
    logger: false,
    connectionTimeout: 15000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });

  const collected: CheckedEmail[] = [];

  try {
    await client.connect();
    const mailboxes = await client.list();

    const inboxFolder =
      mailboxes.find((m) => m.specialUse === '\\Inbox' || m.path.toUpperCase() === 'INBOX')?.path || 'INBOX';

    const spamFolder = mailboxes.find(
      (m) =>
        m.specialUse === '\\Junk' ||
        /^(spam|junk|junk e-mail|bulk mail|\[gmail\]\/spam)$/i.test(m.path) ||
        /\/(spam|junk)$/i.test(m.path)
    )?.path;

    const foldersToRead: Array<{ path: string; placement: 'inbox' | 'spam' }> = [
      { path: inboxFolder, placement: 'inbox' },
    ];
    if (spamFolder) {
      foldersToRead.push({ path: spamFolder, placement: 'spam' });
    }

    for (const target of foldersToRead) {
      const lock = await client.getMailboxLock(target.path);
      try {
        const status = client.mailbox;
        const total = status && typeof status.exists === 'number' ? status.exists : 0;
        if (total === 0) continue;

        const startSeq = Math.max(1, total - 19);
        const range = `${startSeq}:${total}`;

        for await (const msg of client.fetch(range, {
          uid: true,
          envelope: true,
          internalDate: true,
        })) {
          const fromEntry = msg.envelope?.from?.[0];
          const senderEmail = fromEntry?.address || 'unknown@sender';
          const senderName = (fromEntry?.name && fromEntry.name.trim()) || senderEmail.split('@')[0];
          const subject = (msg.envelope?.subject && msg.envelope.subject.trim()) || '(No Subject)';
          const rawDate = msg.internalDate || msg.envelope?.date || new Date();
          const timestamp = new Date(rawDate).toISOString();

          collected.push({
            id: `${account.id}-${target.placement}-${msg.uid}`,
            accountId: account.id,
            senderName,
            senderEmail,
            subject,
            timestamp,
            placement: target.placement,
            folderLabel: target.path,
            toEmail: account.email,
          });
        }
      } finally {
        lock.release();
      }
    }

    collected.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    return collected;
  } finally {
    await client.logout().catch(() => {});
  }
}

async function syncImapAccountWithDedup(account: StoredImapAccount, minAgeMs: number): Promise<void> {
  if (Date.now() - account.lastSyncedMs < minAgeMs) {
    return;
  }
  const existingPromise = inFlightSyncs.get(account.id);
  if (existingPromise) {
    await existingPromise;
    return;
  }

  const task = (async () => {
    try {
      const messages = await fetchImapInboxAndSpam(account);
      account.cachedMessages = messages;
      account.lastSyncedMs = Date.now();
      account.lastSyncedAt = new Date().toISOString();
      account.status = 'connected';
      account.errorMessage = undefined;
    } catch (err: unknown) {
      account.status = 'error';
      account.errorMessage = err instanceof Error ? err.message : 'Sync failed.';
      account.lastSyncedMs = Date.now();
    } finally {
      inFlightSyncs.delete(account.id);
    }
  })();

  inFlightSyncs.set(account.id, task);
  await task;
}

function buildPublicFeedPayload() {
  const accounts: EmailAccount[] = [];
  const emailsByAccount: Record<string, CheckedEmail[]> = {};

  for (const snap of googleSnapshots.values()) {
    accounts.push(snap.account);
    emailsByAccount[snap.account.id] = snap.messages;
  }

  for (const acc of imapAccounts.values()) {
    accounts.push(toPublicAccount(acc));
    emailsByAccount[acc.id] = acc.cachedMessages;
  }

  return {
    accounts,
    emailsByAccount,
    serverTime: new Date().toISOString(),
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public Live Feed (read-only, zero credentials exposed)
  app.get('/api/public/feed', async (_req, res) => {
    const accountsToSync = Array.from(imapAccounts.values());
    await Promise.all(
      accountsToSync.map((acc) => syncImapAccountWithDedup(acc, IMAP_CACHE_TTL_MS))
    );
    res.json(buildPublicFeedPayload());
  });

  app.post('/api/public/refresh', async (_req, res) => {
    const accountsToSync = Array.from(imapAccounts.values());
    await Promise.all(
      accountsToSync.map((acc) => syncImapAccountWithDedup(acc, MANUAL_REFRESH_MIN_GAP_MS))
    );
    res.json(buildPublicFeedPayload());
  });

  // Admin Lock & Auth Routes
  app.get('/api/admin/status', (req, res) => {
    const authHeader = req.headers.authorization;
    let isAdmin = false;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const verified = verifyAdminToken(authHeader.slice(7).trim());
      isAdmin = Boolean(verified);
    }
    res.json({
      mode: getAdminAuthMode(),
      isAdmin,
      adminEmailHint: ADMIN_OWNER_EMAIL,
    });
  });

  app.post('/api/admin/claim', (req, res) => {
    if (getAdminAuthMode() !== 'unclaimed') {
      res.status(403).json({ error: 'Admin password has already been claimed or configured.' });
      return;
    }
    const { password } = req.body as { password?: unknown };
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Admin password must be between 6 and 128 characters.' });
      return;
    }
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    claimedAdminCredential = { salt, hash };

    const token = signAdminToken('admin-passcode');
    res.status(201).json({ token, mode: 'claimed' });
  });

  app.post('/api/admin/login', async (req, res) => {
    try {
      const { password, firebaseIdToken } = req.body as {
        password?: unknown;
        firebaseIdToken?: unknown;
      };

      if (typeof firebaseIdToken === 'string' && firebaseIdToken.length > 0) {
        const verifiedUser = await verifyFirebaseIdToken(firebaseIdToken);
        if (!verifiedUser || verifiedUser.email !== ADMIN_OWNER_EMAIL) {
          res.status(403).json({
            error: `Only the authorized owner (${ADMIN_OWNER_EMAIL}) can unlock Admin via Google Sign-In.`,
          });
          return;
        }
        const token = signAdminToken(verifiedUser.email);
        res.json({ token, mode: getAdminAuthMode() });
        return;
      }

      if (typeof password !== 'string' || password.length === 0) {
        res.status(400).json({ error: 'Please enter the Admin password.' });
        return;
      }

      const envPass = getEnvAdminPasscode();
      if (envPass.length > 0) {
        if (!constantTimeMatchString(password, envPass)) {
          res.status(401).json({ error: 'Incorrect Admin password.' });
          return;
        }
        res.json({ token: signAdminToken('admin-env'), mode: 'env' });
        return;
      }

      if (!claimedAdminCredential) {
        res.status(400).json({ error: 'No Admin password has been claimed yet.' });
        return;
      }

      if (!verifyPasswordAgainstClaimed(password, claimedAdminCredential)) {
        res.status(401).json({ error: 'Incorrect Admin password.' });
        return;
      }

      res.json({ token: signAdminToken('admin-claimed'), mode: 'claimed' });
    } catch {
      res.status(500).json({ error: 'Authentication failed.' });
    }
  });

  // Admin-Only Mailbox Connection & Removal Routes
  app.post('/api/admin/imap/accounts', requireAdmin, async (req: AdminRequest, res) => {
    try {
      const { email, password, provider, host, port } = req.body as {
        email?: unknown;
        password?: unknown;
        provider?: unknown;
        host?: unknown;
        port?: unknown;
      };

      if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (typeof password !== 'string' || password.length === 0 || password.length > 256) {
        res.status(400).json({ error: 'Please enter a valid password or app password.' });
        return;
      }

      const validProviders: EmailProvider[] = ['gmail', 'yahoo', 'zoho', 'yandex', 'aol', 'custom'];
      const normalizedProvider: EmailProvider =
        typeof provider === 'string' && validProviders.includes(provider as EmailProvider)
          ? (provider as EmailProvider)
          : 'custom';

      let targetHost = '';
      let targetPort = 993;

      if (normalizedProvider !== 'custom') {
        targetHost = PROVIDER_IMAP_HOSTS[normalizedProvider].host;
        targetPort = PROVIDER_IMAP_HOSTS[normalizedProvider].port;
      } else {
        if (typeof host !== 'string' || !host.trim()) {
          res.status(400).json({ error: 'Custom IMAP host is required.' });
          return;
        }
        targetHost = host.trim().toLowerCase();
        targetPort = typeof port === 'number' ? port : Number(port) || 993;
        await validateImapTarget(targetHost, targetPort);
      }

      const cleanEmail = email.trim().toLowerCase();
      const accountId = `imap_${crypto.randomUUID().slice(0, 12)}`;
      const candidate: StoredImapAccount = {
        id: accountId,
        email: cleanEmail,
        provider: normalizedProvider,
        host: targetHost,
        port: targetPort,
        password,
        connectedAt: new Date().toISOString(),
        lastSyncedMs: 0,
        status: 'connected',
        cachedMessages: [],
      };

      const messages = await fetchImapInboxAndSpam(candidate);
      candidate.cachedMessages = messages;
      candidate.lastSyncedMs = Date.now();
      candidate.lastSyncedAt = new Date().toISOString();

      for (const [existingId, existing] of imapAccounts.entries()) {
        if (existing.email === cleanEmail) {
          imapAccounts.delete(existingId);
        }
      }
      imapAccounts.set(candidate.id, candidate);

      res.status(201).json({
        account: toPublicAccount(candidate),
        messages,
      });
    } catch (err: unknown) {
      const rawMsg = err instanceof Error ? err.message : 'Unable to connect to IMAP server.';
      const lower = rawMsg.toLowerCase();
      let friendlyMsg = rawMsg;
      if (
        lower.includes('authenticationfailed') ||
        lower.includes('invalid credentials') ||
        lower.includes('command failed') ||
        lower.includes('login')
      ) {
        friendlyMsg =
          'Login rejected by mail server. For Gmail, Yahoo, Zoho, Yandex, and AOL, turn on 2-Step Verification and enter a 16-character App Password (not your regular login password).';
      }
      res.status(400).json({ error: friendlyMsg });
    }
  });

  app.post('/api/admin/google-snapshot', requireAdmin, (req: AdminRequest, res) => {
    const { account, messages } = req.body as {
      account?: EmailAccount;
      messages?: CheckedEmail[];
    };
    if (!account || typeof account.id !== 'string' || typeof account.email !== 'string') {
      res.status(400).json({ error: 'Invalid Google account payload.' });
      return;
    }
    const safeAccount: EmailAccount = {
      id: account.id,
      email: account.email.toLowerCase(),
      provider: 'gmail',
      authMethod: 'google-oauth',
      displayName: account.displayName,
      connectedAt: account.connectedAt || new Date().toISOString(),
      lastSyncedAt: account.lastSyncedAt || new Date().toISOString(),
      status: 'connected',
    };
    const safeMessages = Array.isArray(messages) ? messages.slice(0, 60) : [];
    googleSnapshots.set(safeAccount.id, { account: safeAccount, messages: safeMessages });
    res.json({ ok: true });
  });

  app.delete('/api/admin/accounts/:id', requireAdmin, (req: AdminRequest, res) => {
    const id = req.params.id;
    const removedImap = imapAccounts.delete(id);
    const removedGoogle = googleSnapshots.delete(id);
    if (!removedImap && !removedGoogle) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ ok: true });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InboxPulse server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
