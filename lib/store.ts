/**
 * History storage.
 *  - default: a JSON file (DATA_DIR, ./.data), falling back to memory on read-only hosts
 *  - Supabase when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set
 *  - MongoDB additionally keeps the full article text when MONGODB_URI is set
 * Every row belongs to an anonymous owner, so visitors never see each other's history.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { MongoClient } from 'mongodb';
import type { SummaryRecord } from './types';

export const HISTORY_LIMIT = 100;
const TOTAL_LIMIT = 2000;

export interface Store {
  save(owner: string, record: SummaryRecord): Promise<void>;
  list(owner: string): Promise<SummaryRecord[]>;
  remove(owner: string, id: string): Promise<void>;
  clear(owner: string): Promise<void>;
}

/** Same article (URL) or same pasted result replaces the earlier entry. */
export const sourceKey = (r: SummaryRecord) =>
  r.url ?? createHash('sha256').update(`${r.title}\n${(r.en ?? r.ur)!.summary}`).digest('hex');

export function matches(record: SummaryRecord, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [record.title, record.url, record.en?.title, record.en?.summary, record.ur?.title, record.ur?.summary]
    .some((field) => field?.toLowerCase().includes(q));
}

type Row = { owner: string; record: SummaryRecord };

export class FileStore implements Store {
  private rows: Row[] | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private file: string) {}

  private async load(): Promise<Row[]> {
    if (this.rows) return this.rows;
    try {
      const parsed = JSON.parse(await readFile(this.file, 'utf8'));
      this.rows = Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.error('History file is unreadable, keeping a copy and starting fresh.');
        await rename(this.file, `${this.file}.corrupt`).catch(() => {});
      }
      this.rows = [];
    }
    return this.rows!;
  }

  /** Changes run one at a time so concurrent requests cannot lose entries. */
  private change(update: (rows: Row[]) => Row[]): Promise<void> {
    const run = this.queue.then(async () => {
      this.rows = update(await this.load()).slice(0, TOTAL_LIMIT);
      try {
        await mkdir(path.dirname(this.file), { recursive: true });
        await writeFile(`${this.file}.tmp`, JSON.stringify(this.rows));
        await rename(`${this.file}.tmp`, this.file);
      } catch (error) {
        console.warn('History is kept in memory only:', (error as Error).message);
      }
    });
    this.queue = run.catch(() => {});
    return run;
  }

  save(owner: string, record: SummaryRecord) {
    return this.change((rows) => {
      const others = rows.filter((r) => !(r.owner === owner && sourceKey(r.record) === sourceKey(record)));
      let kept = 1;
      return [{ owner, record }, ...others.filter((r) => r.owner !== owner || ++kept <= HISTORY_LIMIT)];
    });
  }
  async list(owner: string) {
    await this.queue;
    return (await this.load()).filter((r) => r.owner === owner).map((r) => r.record);
  }
  remove(owner: string, id: string) {
    return this.change((rows) => rows.filter((r) => !(r.owner === owner && r.record.id === id)));
  }
  clear(owner: string) {
    return this.change((rows) => rows.filter((r) => r.owner !== owner));
  }
}

const check = <T extends { error: { message: string } | null }>(result: T): T => {
  if (result.error) throw new Error(`Supabase: ${result.error.message}`);
  return result;
};

export class SupabaseStore implements Store {
  constructor(private client: SupabaseClient) {}
  private table = () => this.client.from('summaries');

  async save(owner: string, record: SummaryRecord) {
    check(await this.table().upsert(
      { id: record.id, owner, source_key: sourceKey(record), record, created_at: record.createdAt },
      { onConflict: 'owner,source_key' },
    ));
  }
  async list(owner: string) {
    const { data } = check(await this.table().select('record').eq('owner', owner)
      .order('created_at', { ascending: false }).limit(HISTORY_LIMIT));
    return (data ?? []).map((row) => row.record as SummaryRecord);
  }
  async remove(owner: string, id: string) {
    check(await this.table().delete().eq('owner', owner).eq('id', id));
  }
  async clear(owner: string) {
    check(await this.table().delete().eq('owner', owner));
  }
}

let store: Store | undefined;

export function getStore(): Store {
  if (store) return store;
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  store = url && key
    ? new SupabaseStore(createClient(url, key, { auth: { persistSession: false } }))
    : new FileStore(path.join(/* turbopackIgnore: true */ process.env.DATA_DIR || '.data', 'history.json'));
  return store;
}

let mongo: Promise<MongoClient> | undefined;

async function articles() {
  const uri = process.env.MONGODB_URI;
  if (!uri) return null;
  mongo ??= new MongoClient(uri, { serverSelectionTimeoutMS: 4000 }).connect().catch((error) => {
    mongo = undefined;
    throw error;
  });
  return (await mongo).db().collection('articles');
}

/** Optional full-text archive. A failure here never fails the request. */
export async function archive(action: (collection: NonNullable<Awaited<ReturnType<typeof articles>>>) => Promise<unknown>) {
  try {
    const collection = await articles();
    if (collection) await action(collection);
  } catch (error) {
    console.error('MongoDB archive failed:', (error as Error).message);
  }
}
