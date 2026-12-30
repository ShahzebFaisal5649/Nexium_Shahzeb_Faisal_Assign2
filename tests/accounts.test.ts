import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest, type NextResponse } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { EXAMPLE_EN, EXAMPLE_UR } from '@/lib/examples';

// Accounts against a real Postgres engine (PGlite), with no connection string.
let dir: string;
let summarize: typeof import('@/app/api/summarize/route');
let history: typeof import('@/app/api/history/route');
let auth: typeof import('@/app/api/auth/[action]/route');
let collections: typeof import('@/app/api/collections/route');
let database: typeof import('@/lib/db');

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'blog-acc-'));
  for (const name of ['GEMINI_API_KEY', 'DATABASE_URL', 'POSTGRES_URL', 'PGLITE_DIR', 'VERCEL']) {
    vi.stubEnv(name, '');
  }
  vi.stubEnv('DATA_DIR', dir);
  database = await import('@/lib/db');
  summarize = await import('@/app/api/summarize/route');
  history = await import('@/app/api/history/route');
  auth = await import('@/app/api/auth/[action]/route');
  collections = await import('@/app/api/collections/route');
}, 60_000);
afterAll(async () => {
  await (await database.getDb())?.close();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true }).catch(() => {});
});

/** A browser: keeps its cookies between requests. */
function browser(ip: string) {
  const jar = new Map<string, string>();
  async function send(handler: (r: NextRequest, c: any) => Promise<Response>, url: string, method = 'GET', body?: unknown, context?: unknown) {
    const request = new NextRequest(`http://localhost${url}`, {
      method,
      headers: {
        host: 'localhost',
        'x-real-ip': ip,
        cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const response = (await handler(request, context)) as NextResponse;
    for (const c of response.cookies.getAll()) c.value ? jar.set(c.name, c.value) : jar.delete(c.name);
    return { status: response.status, data: await response.json() };
  }
  const action = (name: string) => ({ params: Promise.resolve({ action: name }) });
  return {
    jar,
    send,
    post: (name: string, body: unknown) => send(auth.POST, `/api/auth/${name}`, 'POST', body, action(name)),
    me: async () => (await send(auth.GET, '/api/auth/me', 'GET', undefined, action('me'))).data,
    summarize: (text: string) => send(summarize.POST, '/api/summarize', 'POST', { text, length: 'short' }),
    list: async () => (await send(history.GET, '/api/history')).data.items as any[],
  };
}

const account = { name: 'Reader', email: 'reader@example.com', password: 'correct horse' };

describe('accounts', () => {
  const laptop = browser('198.51.100.1');
  const phone = browser('198.51.100.2');
  const stranger = browser('198.51.100.3');

  it('creates every table in the blog_summarizer schema and none in public', async () => {
    const db = await database.getDb()!;
    const rows = await db.query("select table_schema, table_name from information_schema.tables where table_schema not in ('pg_catalog', 'information_schema')");
    expect(rows.map((r) => r.table_name).sort()).toEqual(['collections', 'feeds', 'meta', 'rate_limits', 'sessions', 'shares', 'summaries', 'users']);
    expect(new Set(rows.map((r) => r.table_schema))).toEqual(new Set(['blog_summarizer']));
    // Every statement in the schema names it, so a pooled connection's search_path never matters.
    for (const statement of database.SCHEMA) expect(statement).toContain('blog_summarizer.');
  }, 60_000);

  it('gives a recovery code at sign-up that resets the password once', async () => {
    const first = browser('198.51.100.7');
    const made = await first.post('signup', { name: 'Forgetful', email: 'forgetful@example.com', password: 'correct horse' });
    expect(made.data.recoveryCode).toMatch(/^[A-Z2-9]{4} [A-Z2-9]{4} [A-Z2-9]{4}$/);
    const other = browser('198.51.100.8');
    const input = { email: 'forgetful@example.com', code: made.data.recoveryCode.toLowerCase(), password: 'battery staple' };
    expect((await other.post('recover', { ...input, code: 'AAAA AAAA AAAA' })).status).toBe(401);
    const used = await other.post('recover', input);
    expect(used.status).toBe(200);
    expect(used.data.recoveryCode).not.toBe(made.data.recoveryCode);
    expect((await first.me()).user).toBeNull();
    expect((await other.me()).user.hasRecoveryCode).toBe(true);
    expect((await other.post('recover', input)).status).toBe(401);
    expect((await first.post('signin', { email: input.email, password: 'correct horse' })).status).toBe(401);
    expect((await first.post('signin', { email: input.email, password: 'battery staple' })).status).toBe(200);
    expect((await first.post('recovery-code', { password: 'wrong one' })).status).toBe(403);
    expect((await first.post('recovery-code', { password: 'battery staple' })).data.code).toBeTruthy();
  }, 60_000);

  it('moves device history into a new account and keeps it private', async () => {
    expect((await laptop.summarize(EXAMPLE_EN)).data.account).toBe(false);
    expect((await laptop.post('signup', { ...account, password: 'short' })).status).toBe(400);
    const joined = await laptop.post('signup', { ...account, keep: true });
    expect(joined.status).toBe(200);
    expect(joined.data.user).toMatchObject({ email: account.email, name: 'Reader' });
    expect(joined.data.user.password).toBeUndefined();
    expect(await laptop.list()).toHaveLength(1);

    const made = await laptop.summarize(EXAMPLE_UR);
    expect(made.data).toMatchObject({ account: true, saved: true });
    expect(await laptop.list()).toHaveLength(2);
    expect(await stranger.list()).toHaveLength(0);

    expect((await phone.post('signin', { email: account.email, password: 'wrong password' })).status).toBe(401);
    expect((await phone.post('signup', account)).status).toBe(409);
    expect((await phone.post('signin', account)).status).toBe(200);
    expect(await phone.list()).toHaveLength(2);

    const [row] = await (await database.getDb()!).query('select password from blog_summarizer.users');
    expect(row.password).toMatch(/^scrypt\$/);
    expect(row.password).not.toContain(account.password);
  }, 60_000);

  it('stores tags and collections, and only for their owner', async () => {
    const [first] = await laptop.list();
    expect((await laptop.send(collections.POST, '/api/collections', 'POST', { id: 'c1', name: 'Work' })).status).toBe(200);
    const meta = { tags: ['Gardens', 'gardens'], collection: 'c1', note: 'good', starred: true, read: true };
    expect((await laptop.send(history.PATCH, `/api/history?id=${first.id}`, 'PATCH', { meta })).status).toBe(200);
    expect((await laptop.list())[0].meta).toEqual({ ...meta, tags: ['gardens'] });

    // Summarizing the same article again keeps what the reader added.
    await laptop.summarize(EXAMPLE_UR);
    expect((await laptop.list())[0].meta.note).toBe('good');

    await stranger.post('signup', { name: 'Other', email: 'other@example.com', password: 'another one!' });
    const [mine] = await laptop.list();
    expect((await stranger.send(history.PATCH, `/api/history?id=${mine.id}`, 'PATCH', { meta })).status).toBe(404);
    await stranger.send(history.DELETE, `/api/history?id=${mine.id}`, 'DELETE');
    expect((await stranger.send(collections.GET, '/api/collections')).data.items).toEqual([]);
    expect(await laptop.list()).toHaveLength(2);

    await laptop.send(collections.DELETE, '/api/collections?id=c1', 'DELETE');
    expect((await laptop.list())[0].meta.collection).toBeNull();
  }, 60_000);

  it('imports a backup once', async () => {
    const items = await laptop.list();
    const again = await stranger.send(history.POST, '/api/history', 'POST', { items: [...items, { id: 'bad' }] });
    expect(again.data.added).toBe(2);
    expect((await stranger.send(history.POST, '/api/history', 'POST', { items })).data.added).toBe(0);
  }, 60_000);

  it('ends sessions on the server', async () => {
    const stolen = laptop.jar.get('session')!;
    await laptop.post('signout', {});
    expect((await laptop.me()).user).toBeNull();
    expect(await laptop.list()).toHaveLength(0);
    laptop.jar.set('session', stolen);
    expect((await laptop.me()).user).toBeNull();

    expect((await phone.post('password', { password: account.password, next: 'a new password' })).status).toBe(200);
    expect((await phone.me()).user.email).toBe(account.email);
    expect((await phone.post('delete', { password: 'a new password' })).status).toBe(200);
    const rows = await (await database.getDb()!).query("select count(*)::int as n from blog_summarizer.users where email = $1", [account.email]);
    expect(rows[0].n).toBe(0);
  }, 60_000);

  it('slows down password guessing', async () => {
    const guesser = browser('198.51.100.9');
    let status = 0;
    for (let i = 0; i < 9; i++) status = (await guesser.post('signin', { email: 'other@example.com', password: 'guess' })).status;
    expect(status).toBe(429);
  }, 60_000);

  it('says accounts are unavailable in production without a database', async () => {
    vi.stubEnv('VERCEL', '1');
    vi.resetModules();
    const fresh = await import('@/app/api/auth/[action]/route');
    const request = new NextRequest('http://localhost/api/auth/me', { headers: { host: 'localhost' } });
    const data = await (await fresh.GET(request, { params: Promise.resolve({ action: 'me' }) })).json();
    expect(data).toMatchObject({ accounts: false, user: null });
    vi.stubEnv('VERCEL', '');
  }, 60_000);
});

describe('page extraction', () => {
  it('leaves out blocks that are only links', async () => {
    const { extractArticle } = await import('@/lib/extract');
    const words = 'Readable sentences about one subject keep this paragraph long enough to count. '.repeat(5);
    const { text } = extractArticle(`<article><p>${words}</p><p><a href="/a">Subscribe to our letter</a></p><p>See <a href="/b">the notes</a> for how the soil was tested last year.</p></article>`);
    expect(text).not.toContain('Subscribe');
    expect(text).toContain('See the notes');
  });

  it('keeps an article inside a wrapper named after its sidebar', async () => {
    const { extractArticle } = await import('@/lib/extract');
    const words = 'Readable sentences about one subject keep this paragraph long enough to count. '.repeat(5);
    const html = `<div class="content has-sidebar"><article><p>${words}</p></article></div><div class="sidebar"><p>Buy now.</p></div>`;
    const { text } = extractArticle(html);
    expect(text).toContain('Readable sentences');
    expect(text).not.toContain('Buy now');
  });
});
