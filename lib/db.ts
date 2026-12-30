/**
 * Postgres access: DATABASE_URL (or POSTGRES_URL) in production, an embedded PGlite for
 * local work and tests.
 *
 * The production database is shared with other apps, so every table lives in the
 * `blog_summarizer` schema and every statement names it. A pooled connection cannot
 * rely on a session search_path.
 */
export type Row = Record<string, any>;
export type Query = (sql: string, params?: unknown[]) => Promise<Row[]>;
export interface Db {
  query: Query;
  tx<T>(fn: (query: Query) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const VERSION = 3;

export const SCHEMA = [
  `create table if not exists blog_summarizer.meta (id int primary key, version int not null)`,
  `create table if not exists blog_summarizer.users (
     id uuid primary key,
     email text not null unique,
     name text not null,
     password text not null,
     created_at timestamptz not null default now()
   )`,
  `create table if not exists blog_summarizer.sessions (
     token_hash text primary key,
     user_id uuid not null references blog_summarizer.users(id) on delete cascade,
     expires_at timestamptz not null,
     created_at timestamptz not null default now()
   )`,
  // owner is either a hashed anonymous cookie or "u:<user id>".
  `create table if not exists blog_summarizer.summaries (
     owner text not null,
     id text not null,
     source_key text not null,
     record jsonb not null,
     meta jsonb not null default '{}'::jsonb,
     created_at timestamptz not null default now(),
     primary key (owner, id),
     unique (owner, source_key)
   )`,
  `create index if not exists summaries_owner_created on blog_summarizer.summaries (owner, created_at desc)`,
  `create table if not exists blog_summarizer.collections (
     owner text not null,
     id text not null,
     name text not null,
     created_at timestamptz not null default now(),
     primary key (owner, id)
   )`,
  // Blogs a reader follows.
  `create table if not exists blog_summarizer.feeds (
     owner text not null,
     url text not null,
     title text not null,
     created_at timestamptz not null default now(),
     primary key (owner, url)
   )`,
  // Public read-only copies. The record holds no tags or notes.
  `create table if not exists blog_summarizer.shares (
     token text primary key,
     owner text not null,
     source_key text not null,
     record jsonb not null,
     created_at timestamptz not null default now(),
     unique (owner, source_key)
   )`,
  `create table if not exists blog_summarizer.rate_limits (
     key text primary key,
     count int not null,
     reset_at timestamptz not null
   )`,
  // Version 3: hash of the one-time code that resets a forgotten password.
  `alter table blog_summarizer.users add column if not exists recovery_hash text`,
];

async function connectPg(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  const local = /@(localhost|127\.0\.0\.1)/.test(url);
  const pool = new pg.Pool({
    connectionString: url,
    max: 3,
    connectionTimeoutMillis: 8000,
    ssl: local || /sslmode=/.test(url) ? undefined : { rejectUnauthorized: true },
  });
  pool.on('error', (error) => console.error('Database connection lost:', error.message));
  const wrap = (c: { query: (sql: string, params?: unknown[]) => Promise<{ rows: Row[] }> }): Query =>
    async (sql, params = []) => (await c.query(sql, params)).rows;
  return {
    query: wrap(pool),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const out = await fn(wrap(client));
        await client.query('commit');
        return out;
      } catch (error) {
        await client.query('rollback').catch(() => {});
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function connectPglite(dir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) (await import('node:fs')).mkdirSync(dir, { recursive: true });
  const db = new PGlite(dir);
  const wrap = (c: { query: (sql: string, params?: any[]) => Promise<{ rows: unknown[] }> }): Query =>
    async (sql, params = []) => (await c.query(sql, params as any[])).rows as Row[];
  return {
    query: wrap(db),
    tx: (fn) => db.transaction((t) => fn(wrap(t))),
    close: () => db.close(),
  };
}

/** Creates the schema. Safe on every cold start: the usual case is one quick query. */
export async function migrate(db: Db): Promise<Db> {
  const [found] = await db.query("select to_regclass('blog_summarizer.meta') is not null as ok");
  if (found.ok) {
    const [row] = await db.query('select version from blog_summarizer.meta');
    if (row?.version >= VERSION) return db;
  }
  await db.tx(async (query) => {
    // Stops two instances creating tables at the same moment.
    await query('select pg_advisory_xact_lock(72700231)');
    await query('create schema if not exists blog_summarizer');
    for (const statement of SCHEMA) await query(statement);
    await query(
      'insert into blog_summarizer.meta (id, version) values (1, $1) on conflict (id) do update set version = excluded.version',
      [VERSION],
    );
  });
  return db;
}

let shared: Promise<Db> | undefined;

/** True when accounts can work here. Production without a database says no. */
export const hasDatabase = () =>
  !!(process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.PGLITE_DIR) ||
  (!process.env.VERCEL && process.env.NODE_ENV !== 'production');

export function getDb(): Promise<Db> | null {
  if (!hasDatabase()) return null;
  shared ??= (async () => {
    const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (url) return migrate(await connectPg(url));
    return migrate(await connectPglite(process.env.PGLITE_DIR || `${process.env.DATA_DIR || '.data'}/pg`));
  })().catch((error) => {
    shared = undefined;
    throw error;
  });
  return shared;
}
