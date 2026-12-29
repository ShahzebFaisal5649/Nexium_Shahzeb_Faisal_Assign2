import { getDb } from './db';
import type { SummaryRecord } from './types';

export const TOKEN = /^[A-Za-z0-9_-]{20,40}$/;

/** The public copy of a summary, or null when the link was never made or has been removed. */
export async function findShare(token: string): Promise<SummaryRecord | null> {
  const db = TOKEN.test(token) ? getDb() : null;
  if (!db) return null;
  const [row] = await (await db).query('select record from blog_summarizer.shares where token = $1', [token]);
  return (row?.record as SummaryRecord) ?? null;
}
