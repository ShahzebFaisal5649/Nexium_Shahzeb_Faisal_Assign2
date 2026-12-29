/**
 * The library of someone who is not signed in, kept in the browser. On hosts without a
 * database the server forgets entries between requests, so this copy is what keeps
 * history working. Signed-in libraries are never written here.
 */
import type { Collection, SummaryRecord } from './types';

const KEY = 'blog-summarizer:history';
const COLLECTIONS = 'blog-summarizer:collections';
const FEEDS = 'blog-summarizer:feeds';
export const LOCAL_LIMIT = 100;

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

export const recordKey = (r: SummaryRecord) => r.url ?? `${r.title}\n${(r.en ?? r.ur)?.summary ?? ''}`;

function readList<T>(storage: Storage, key: string): T[] {
  try {
    const data = JSON.parse(storage.getItem(key) ?? '[]');
    return Array.isArray(data) ? data.filter((r) => r && typeof r.id === 'string') : [];
  } catch {
    return [];
  }
}

function write(storage: Storage, key: string, value: unknown) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the server copy is all there is.
  }
}

export const readLocal = (storage: Storage) => readList<SummaryRecord>(storage, KEY).filter((r) => r.en || r.ur);
export const writeLocal = (storage: Storage, items: SummaryRecord[]) => write(storage, KEY, items.slice(0, LOCAL_LIMIT));
export const readCollections = (storage: Storage) => readList<Collection>(storage, COLLECTIONS);
export const writeCollections = (storage: Storage, items: Collection[]) => write(storage, COLLECTIONS, items);

/** Blogs followed on this device while signed out. */
export interface Followed {
  url: string;
  title: string;
}
export function readFeeds(storage: Storage): Followed[] {
  try {
    const data = JSON.parse(storage.getItem(FEEDS) ?? '[]');
    return Array.isArray(data) ? data.filter((f) => f && typeof f.url === 'string' && typeof f.title === 'string').slice(0, 20) : [];
  } catch {
    return [];
  }
}
export const writeFeeds = (storage: Storage, items: Followed[]) => write(storage, FEEDS, items.slice(0, 20));

/** Newest first, one entry per article. Tags and notes survive a re-summarize. */
export function mergeHistory(...lists: SummaryRecord[][]): SummaryRecord[] {
  const byKey = new Map<string, SummaryRecord>();
  for (const record of lists.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    const kept = byKey.get(recordKey(record));
    if (!kept) byKey.set(recordKey(record), record);
    else if (!kept.meta && record.meta) byKey.set(recordKey(record), { ...kept, meta: record.meta });
  }
  return [...byKey.values()];
}

export function searchHistory(items: SummaryRecord[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((r) =>
    [r.title, r.url, r.en?.title, r.en?.summary, r.ur?.title, r.ur?.summary, r.meta?.note, ...(r.meta?.tags ?? [])]
      .some((f) => f?.toLowerCase().includes(q)),
  );
}
