/**
 * History storage.
 *  - default: a JSON file (DATA_DIR, ./.data), falling back to memory on read-only hosts
 *  - Postgres when DATABASE_URL or POSTGRES_URL is set (tables in the blog_summarizer schema)
 *  - otherwise Supabase when SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set
 *  - MongoDB additionally keeps the full article text when MONGODB_URI is set
 * Every row belongs to an anonymous owner, so visitors never see each other's history.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { MongoClient } from 'mongodb';
import { getDb, type Db } from './db';
import type { Meta, SummaryRecord } from './types';

export const HISTORY_LIMIT = 100;
export const ACCOUNT_LIMIT = 500;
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

export class PostgresStore implements Store {
  constructor(private db: () => Promise<Db>, private limit = HISTORY_LIMIT) {}

  async save(owner: string, record: SummaryRecord) {
    const { meta, ...plain } = record;
    const db = await this.db();
    await db.tx(async (query) => {
      // A re-summarized article keeps the tags and notes already on it.
      await query(
        `insert into blog_summarizer.summaries (owner, id, source_key, record, meta, created_at)
         values ($1, $2, $3, $4::jsonb, $5::jsonb, $6)
         on conflict (owner, source_key) do update
         set id = excluded.id, record = excluded.record, created_at = excluded.created_at`,
        [owner, record.id, sourceKey(record), JSON.stringify(plain), JSON.stringify(meta ?? {}), record.createdAt],
      );
      await query(
        `delete from blog_summarizer.summaries where owner = $1 and id in
         (select id from blog_summarizer.summaries where owner = $1 order by created_at desc offset $2)`,
        [owner, this.limit],
      );
    });
  }
  async list(owner: string) {
    const rows = await (await this.db()).query(
      'select record, meta from blog_summarizer.summaries where owner = $1 order by created_at desc limit $2',
      [owner, this.limit],
    );
    return rows.map((row) =>
      (Object.keys(row.meta).length ? { ...row.record, meta: row.meta } : row.record) as SummaryRecord,
    );
  }
  /** Adds entries saved elsewhere. Never overwrites one the account already has. */
  async importMany(owner: string, records: SummaryRecord[]) {
    const db = await this.db();
    let added = 0;
    await db.tx(async (query) => {
      for (const { meta, ...plain } of records) {
        const rows = await query(
          `insert into blog_summarizer.summaries (owner, id, source_key, record, meta, created_at)
           values ($1, $2, $3, $4::jsonb, $5::jsonb, $6) on conflict do nothing returning id`,
          [owner, plain.id, sourceKey(plain), JSON.stringify(plain), JSON.stringify(meta ?? {}), plain.createdAt],
        );
        added += rows.length;
      }
      await query(
        `delete from blog_summarizer.summaries where owner = $1 and id in
         (select id from blog_summarizer.summaries where owner = $1 order by created_at desc offset $2)`,
        [owner, this.limit],
      );
    });
    return added;
  }
  async setMeta(owner: string, id: string, meta: Meta) {
    const rows = await (await this.db()).query(
      'update blog_summarizer.summaries set meta = $3::jsonb where owner = $1 and id = $2 returning id',
      [owner, id, JSON.stringify(meta)],
    );
    return rows.length > 0;
  }
  /** Deleting a summary also takes down its public link. */
  async remove(owner: string, id: string) {
    await (await this.db()).tx(async (query) => {
      await query(
        `delete from blog_summarizer.shares where owner = $1 and source_key in
         (select source_key from blog_summarizer.summaries where owner = $1 and id = $2)`,
        [owner, id],
      );
      await query('delete from blog_summarizer.summaries where owner = $1 and id = $2', [owner, id]);
    });
  }
  async clear(owner: string) {
    await (await this.db()).tx(async (query) => {
      await query('delete from blog_summarizer.shares where owner = $1', [owner]);
      await query('delete from blog_summarizer.summaries where owner = $1', [owner]);
    });
  }
}

let store: Store | undefined;

export function getStore(): Store {
  if (store) return store;
  if (process.env.DATABASE_URL || process.env.POSTGRES_URL) return (store = new PostgresStore(() => getDb()!));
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

/** Where signed-in history lives. Only call with a signed-in owner. */
export const accountStore = () => new PostgresStore(() => getDb()!, ACCOUNT_LIMIT);
