import type { CheckedEmail } from '../types/inbox';

interface GmailListResponse {
  messages?: Array<{ id: string; threadId: string }>;
  error?: { message?: string; code?: number };
}

interface GmailMessageHeader {
  name: string;
  value: string;
}

interface GmailMessageResponse {
  id: string;
  labelIds?: string[];
  snippet?: string;
  internalDate?: string;
  payload?: {
    headers?: GmailMessageHeader[];
  };
}

function parseFromHeader(rawFrom: string): { senderName: string; senderEmail: string } {
  const trimmed = rawFrom.trim();
  const angleMatch = trimmed.match(/^(?:"?([^"]*)"?\s*)?<([^>]+)>$/);
  if (angleMatch) {
    const email = angleMatch[2].trim();
    const name = (angleMatch[1] || '').trim() || email.split('@')[0];
    return { senderName: name, senderEmail: email };
  }
  if (trimmed.includes('@')) {
    return { senderName: trimmed.split('@')[0], senderEmail: trimmed };
  }
  return { senderName: trimmed || 'Unknown Sender', senderEmail: 'unknown@sender' };
}

function formatFolderLabel(labelIds: string[]): string {
  if (labelIds.includes('SPAM')) return 'SPAM';
  if (labelIds.includes('CATEGORY_PROMOTIONS')) return 'INBOX · Promotions';
  if (labelIds.includes('CATEGORY_SOCIAL')) return 'INBOX · Social';
  if (labelIds.includes('CATEGORY_UPDATES')) return 'INBOX · Updates';
  if (labelIds.includes('CATEGORY_FORUMS')) return 'INBOX · Forums';
  return 'INBOX';
}

export async function fetchGmailInboxAndSpam(
  accessToken: string,
  accountId: string,
  accountEmail: string,
  maxMessages = 30
): Promise<CheckedEmail[]> {
  // Fetch both INBOX and SPAM explicitly so we capture spam messages even when inbox is busy
  const [inboxListRes, spamListRes] = await Promise.all([
    fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?labelIds=INBOX&maxResults=${Math.ceil(maxMessages * 0.7)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    ),
    fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?labelIds=SPAM&includeSpamTrash=true&maxResults=${Math.ceil(maxMessages * 0.4)}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    ),
  ]);

  if (inboxListRes.status === 401 || spamListRes.status === 401) {
    throw new Error('SESSION_EXPIRED');
  }

  const inboxJson = (await inboxListRes.json()) as GmailListResponse;
  const spamJson = (await spamListRes.json()) as GmailListResponse;

  if (!inboxListRes.ok) {
    throw new Error(inboxJson.error?.message || 'Failed to read Gmail inbox.');
  }
  if (!spamListRes.ok) {
    throw new Error(spamJson.error?.message || 'Failed to read Gmail spam folder.');
  }

  const uniqueIds = new Set<string>();
  const combinedRefs: Array<{ id: string }> = [];

  for (const m of [...(inboxJson.messages || []), ...(spamJson.messages || [])]) {
    if (!uniqueIds.has(m.id)) {
      uniqueIds.add(m.id);
      combinedRefs.push(m);
    }
  }

  if (combinedRefs.length === 0) {
    return [];
  }

  const results: CheckedEmail[] = [];
  const batchSize = 10;

  for (let i = 0; i < combinedRefs.length; i += batchSize) {
    const chunk = combinedRefs.slice(i, i + batchSize);
    const details = await Promise.all(
      chunk.map(async (ref) => {
        const res = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(ref.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date&metadataHeaders=To`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (!res.ok) return null;
        return (await res.json()) as GmailMessageResponse;
      })
    );

    for (const msg of details) {
      if (!msg) continue;
      const labels = msg.labelIds || [];
      const isSpam = labels.includes('SPAM');
      const isInbox = labels.includes('INBOX');
      if (!isSpam && !isInbox) continue;

      const headers = msg.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';

      const { senderName, senderEmail } = parseFromHeader(getHeader('From'));
      const subject = getHeader('Subject').trim() || '(No Subject)';
      const toEmail = getHeader('To').trim() || accountEmail;
      const internalMs = msg.internalDate ? Number(msg.internalDate) : NaN;
      const parsedDate = !Number.isNaN(internalMs)
        ? new Date(internalMs)
        : new Date(getHeader('Date') || Date.now());

      results.push({
        id: `${accountId}-${msg.id}`,
        accountId,
        senderName,
        senderEmail,
        subject,
        timestamp: parsedDate.toISOString(),
        placement: isSpam ? 'spam' : 'inbox',
        folderLabel: formatFolderLabel(labels),
        snippet: msg.snippet,
        labels,
        toEmail,
      });
    }
  }

  results.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return results;
}
