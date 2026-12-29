import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest, type NextResponse } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { EXAMPLE_EN } from '@/lib/examples';
import { discoverFeed, parseFeed } from '@/lib/feed';

describe('feeds', () => {
  it('reads RSS, skipping entries without a web address and stripping markup', () => {
    const rss = `<?xml version="1.0"?><rss version="2.0"><channel><title>Field &amp; Desk</title><link>https://blog.example/</link>
      <item><title><![CDATA[Soil <b>notes</b>]]></title><link>/soil</link><pubDate>Mon, 06 Jan 2025 10:00:00 GMT</pubDate>
      <description>&lt;p&gt;Cover the soil.&lt;script&gt;alert(1)&lt;/script&gt;&lt;/p&gt;</description></item>
      <item><title>Bad</title><link>javascript:alert(1)</link></item></channel></rss>`;
    const feed = parseFeed(rss, 'https://blog.example/feed.xml')!;
    expect(feed.title).toBe('Field & Desk');
    expect(feed.entries).toEqual([{ title: 'Soil notes', url: 'https://blog.example/soil', published: '2025-01-06T10:00:00.000Z', teaser: 'Cover the soil.' }]);
  });

  it('reads Atom and takes the page link, not the self link', () => {
    const atom = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Notes</title><entry><title>One</title>
      <link rel="self" href="https://a.example/api/1"/><link rel="alternate" href="https://a.example/one"/><updated>2025-02-01T00:00:00Z</updated></entry></feed>`;
    expect(parseFeed(atom, 'https://a.example/atom')!.entries[0].url).toBe('https://a.example/one');
  });

  it('stays quick on a feed made of tags that never close', () => {
    for (const bad of ['<item>', '<title>', '<![CDATA[', '<script>']) {
      const started = Date.now();
      parseFeed(`<rss><channel><item><link>https://a.example/1</link></item>${`<item><link>https://a.example/2</link><description>${bad.repeat(40_000)}</description></item>`}${bad.repeat(100_000)}`, 'https://a.example');
      expect(Date.now() - started).toBeLessThan(1500);
    }
  });

  it('finds the feed a page advertises, and rejects ordinary pages', () => {
    const html = '<html><head><link rel="alternate" type="application/rss+xml" href="/feed"></head></html>';
    expect(discoverFeed(html, 'https://a.example/blog')).toBe('https://a.example/feed');
    expect(parseFeed(html, 'https://a.example')).toBeNull();
  });
});

describe('following blogs and public links', () => {
  let dir: string;
  let wire: typeof import('@/app/api/wire/route');
  let share: typeof import('@/app/api/share/route');
  let auth: typeof import('@/app/api/auth/[action]/route');
  let summarize: typeof import('@/app/api/summarize/route');
  let history: typeof import('@/app/api/history/route');
  let lib: typeof import('@/lib/share');
  let database: typeof import('@/lib/db');

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'blog-wire-'));
    for (const name of ['GEMINI_API_KEY', 'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'MONGODB_URI', 'DATABASE_URL', 'POSTGRES_URL', 'PGLITE_DIR', 'VERCEL']) vi.stubEnv(name, '');
    vi.stubEnv('DATA_DIR', dir);
    wire = await import('@/app/api/wire/route');
    share = await import('@/app/api/share/route');
    auth = await import('@/app/api/auth/[action]/route');
    summarize = await import('@/app/api/summarize/route');
    history = await import('@/app/api/history/route');
    lib = await import('@/lib/share');
    database = await import('@/lib/db');
  }, 60_000);
  afterAll(async () => {
    await (await database.getDb())?.close();
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  function reader(ip: string) {
    const jar = new Map<string, string>();
    return async (handler: (r: NextRequest, c: any) => Promise<Response>, url: string, method = 'GET', body?: unknown, context?: unknown) => {
      const request = new NextRequest(`http://localhost${url}`, {
        method,
        headers: { host: 'localhost', 'x-real-ip': ip, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const response = (await handler(request, context)) as NextResponse;
      for (const c of response.cookies.getAll()) c.value ? jar.set(c.name, c.value) : jar.delete(c.name);
      return { status: response.status, data: await response.json() };
    };
  }
  const join = (who: ReturnType<typeof reader>, email: string) =>
    who(auth.POST, '/api/auth/signup', 'POST', { name: 'Reader', email, password: 'long enough' }, { params: Promise.resolve({ action: 'signup' }) });

  it('keeps each account\'s list and links to itself', async () => {
    const a = reader('198.51.100.20');
    const b = reader('198.51.100.21');
    expect((await a(wire.GET, '/api/wire')).status).toBe(401);
    expect((await a(share.POST, '/api/share', 'POST', { id: 'x' })).status).toBe(401);
    expect((await a(wire.GET, '/api/wire?url=http://127.0.0.1/feed')).status).toBe(400);
    await join(a, 'a@example.com');
    await join(b, 'b@example.com');

    expect((await a(wire.POST, '/api/wire', 'POST', { url: 'javascript:1' })).status).toBe(400);
    await a(wire.POST, '/api/wire', 'POST', { url: 'https://blog.example/feed', title: 'Blog' });
    expect((await a(wire.GET, '/api/wire')).data.items).toEqual([{ url: 'https://blog.example/feed', title: 'Blog' }]);
    expect((await b(wire.GET, '/api/wire')).data.items).toEqual([]);

    const { record } = (await a(summarize.POST, '/api/summarize', 'POST', { text: EXAMPLE_EN })).data;
    await a(history.PATCH, `/api/history?id=${record.id}`, 'PATCH', { meta: { note: 'private words', tags: ['secret'] } });
    expect((await b(share.POST, '/api/share', 'POST', { id: record.id })).status).toBe(404);
    const { token } = (await a(share.POST, '/api/share', 'POST', { id: record.id })).data;
    const published = (await lib.findShare(token))!;
    expect(published.title).toBe(record.title);
    expect(JSON.stringify(published)).not.toMatch(/private words|secret/);
    expect((await a(share.POST, '/api/share', 'POST', { id: record.id })).data.token).toBe(token);
    expect((await b(share.DELETE, `/api/share?token=${token}`, 'DELETE')).status).toBe(404);
    expect(await lib.findShare(token)).not.toBeNull();

    await a(history.DELETE, `/api/history?id=${record.id}`, 'DELETE');
    expect(await lib.findShare(token)).toBeNull();
    await a(wire.DELETE, '/api/wire?url=https%3A%2F%2Fblog.example%2Ffeed', 'DELETE');
    expect((await a(wire.GET, '/api/wire')).data.items).toEqual([]);
  }, 60_000);
});
