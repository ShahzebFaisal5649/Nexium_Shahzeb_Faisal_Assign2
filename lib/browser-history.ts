/**
 * A copy of the visitor's history kept in the browser. On hosts without a database the
 * server forgets entries between requests, so this copy is what keeps history working.
 */
import type { SummaryRecord } from './types';

const KEY = 'blog-summarizer:history';
const LIMIT = 50;

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

export const recordKey = (r: SummaryRecord) => r.url ?? `${r.title}\n${(r.en ?? r.ur)?.summary ?? ''}`;

export function readLocal(storage: Storage): SummaryRecord[] {
  try {
    const data = JSON.parse(storage.getItem(KEY) ?? '[]');
    return Array.isArray(data) ? data.filter((r) => r && typeof r.id === 'string' && (r.en || r.ur)) : [];
  } catch {
    return [];
  }
}

export function writeLocal(storage: Storage, items: SummaryRecord[]) {
  try {
    storage.setItem(KEY, JSON.stringify(items.slice(0, LIMIT)));
  } catch {
    // Storage full or blocked: the server copy is all there is.
  }
}

/** Newest first, one entry per article. */
export function mergeHistory(...lists: SummaryRecord[][]): SummaryRecord[] {
  const seen = new Set<string>();
  return lists
    .flat()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter((r) => !seen.has(recordKey(r)) && !!seen.add(recordKey(r)));
}

export function searchHistory(items: SummaryRecord[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((r) =>
    [r.title, r.url, r.en?.title, r.en?.summary, r.ur?.title, r.ur?.summary].some((f) => f?.toLowerCase().includes(q)),
  );
}
