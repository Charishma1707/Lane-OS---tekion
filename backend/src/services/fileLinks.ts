import type { FileStorage } from '../interfaces/fileStorage';

export interface StoredRow {
  url: string;
  storageKey?: string | null;
}

/**
 * Turns a saved file row into what the browser receives: a working link, never the storage key.
 * Rows saved before storage keys keep their old address. A file that cannot be linked is marked, so one bad file
 * never stops the page from loading.
 */
export async function withFileUrl<T extends StoredRow>(storage: FileStorage, file: T): Promise<Omit<T, 'storageKey'> & { url: string; unavailable?: boolean }> {
  const { storageKey, ...rest } = file;
  if (!storageKey) return rest;
  try {
    return { ...rest, url: await storage.url(storageKey) };
  } catch (error) {
    console.error('Could not link a stored file:', (error as Error).message);
    return { ...rest, unavailable: true };
  }
}

/** `withFileUrl` for a list of rows. */
export function withFileUrls<T extends StoredRow>(storage: FileStorage, files: T[]) {
  return Promise.all(files.map((file) => withFileUrl(storage, file)));
}

interface MessageRow {
  id: string;
  sender: string;
  kind: string;
  text: string;
  seq?: number;
  createdAt?: Date;
  audioStorageKey?: string | null;
  audioUrl?: string | null; // only set for the message made up from an old complaint
  images?: StoredRow[];
}

interface ComplaintRow {
  id?: string;
  text?: string;
  createdAt?: Date;
  images: StoredRow[];
  audioUrl?: string | null;
  audioStorageKey?: string | null;
  messages?: MessageRow[];
}

async function audioLink(storage: FileStorage, url: string | null | undefined, storageKey: string | null | undefined) {
  if (!url && !storageKey) return null;
  const audio = await withFileUrl(storage, { url: url ?? `/uploads/${storageKey}`, storageKey });
  return audio.unavailable ? null : audio.url;
}

/** A complaint saved before the chat has no messages: show what the customer wrote as one. */
function messagesOf(complaint: ComplaintRow): MessageRow[] {
  if (complaint.messages?.length) return complaint.messages;
  return [{
    id: `${complaint.id}-text`, seq: 1, sender: 'CUSTOMER', kind: 'TEXT', text: complaint.text ?? '', createdAt: complaint.createdAt,
    images: complaint.images, audioUrl: complaint.audioUrl, audioStorageKey: complaint.audioStorageKey,
  }];
}

async function presentMessage(storage: FileStorage, { images, audioStorageKey, audioUrl, ...message }: MessageRow) {
  return { ...message, images: await withFileUrls(storage, images ?? []), audioUrl: await audioLink(storage, audioUrl, audioStorageKey) };
}

/** A complaint as sent to the browser: photos and voice notes linked, storage keys removed. */
export async function presentComplaint<T extends ComplaintRow>(storage: FileStorage, complaint: T) {
  const { images, audioUrl, audioStorageKey, messages, ...rest } = complaint;
  const [linked, audio, thread] = await Promise.all([
    withFileUrls(storage, images as T['images'][number][]),
    audioLink(storage, audioUrl, audioStorageKey),
    messages === undefined ? undefined : Promise.all(messagesOf(complaint).map((message) => presentMessage(storage, message))),
  ]);
  return { ...rest, images: linked, audioUrl: audio, ...(thread ? { messages: thread } : {}) };
}
