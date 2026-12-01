export type EmailProvider = 'gmail' | 'yahoo' | 'zoho' | 'yandex' | 'aol' | 'custom';

export type MailPlacement = 'inbox' | 'spam';

export interface CheckedEmail {
  id: string;
  accountId: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  timestamp: string; // ISO 8601
  placement: MailPlacement;
  folderLabel: string;
  snippet?: string;
  labels?: string[];
  toEmail?: string;
}

export interface EmailAccount {
  id: string;
  email: string;
  provider: EmailProvider;
  authMethod: 'google-oauth' | 'imap';
  displayName?: string;
  photoURL?: string;
  connectedAt: string;
  lastSyncedAt?: string;
  status: 'connected' | 'needs-reconnect' | 'syncing' | 'error';
  errorMessage?: string;
  host?: string;
  port?: number;
}

export interface PublicFeedResponse {
  accounts: EmailAccount[];
  emailsByAccount: Record<string, CheckedEmail[]>;
  serverTime: string;
}

export interface ProviderPreset {
  id: EmailProvider;
  label: string;
  host: string;
  port: number;
  helpText: string;
}

export const PROVIDER_PRESETS: Record<Exclude<EmailProvider, 'custom'>, ProviderPreset> = {
  gmail: {
    id: 'gmail',
    label: 'Gmail',
    host: 'imap.gmail.com',
    port: 993,
    helpText: 'Use Google Sign-In above, or IMAP with a 16-character Google App Password.',
  },
  yahoo: {
    id: 'yahoo',
    label: 'Yahoo',
    host: 'imap.mail.yahoo.com',
    port: 993,
    helpText: 'Generate an App Password in Yahoo Account Security settings.',
  },
  zoho: {
    id: 'zoho',
    label: 'Zoho',
    host: 'imap.zoho.com',
    port: 993,
    helpText: 'Enable IMAP Access in Zoho Mail Settings and use an App-Specific Password if 2FA is on.',
  },
  yandex: {
    id: 'yandex',
    label: 'Yandex',
    host: 'imap.yandex.com',
    port: 993,
    helpText: 'Enable IMAP in Yandex Mail settings and create an App Password.',
  },
  aol: {
    id: 'aol',
    label: 'AOL',
    host: 'imap.aol.com',
    port: 993,
    helpText: 'Generate an App Password under AOL Account Security.',
  },
};
