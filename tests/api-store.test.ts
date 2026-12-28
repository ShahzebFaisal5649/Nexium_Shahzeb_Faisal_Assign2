import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SAMPLE_EN } from '@/app/components/sample';
import { summarize } from '@/lib/pipeline';
import { FileStore, SupabaseStore, matches } from '@/lib/store';

let dir: string;
let POST: (r: NextRequest) => Promise<Response>;
let history: typeof import('@/app/api/history/route');

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'blog-'));
  // Tests must never reach a real database or API.
  for (const name of ['GEMINI_API_KEY', 'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'MONGODB_URI']) {
    vi.stubEnv(name, '');
  }
  vi.stubEnv('DATA_DIR', dir);
  POST = (await import('@/app/api/summarize/route')).POST;
  history = await import('@/app/api/history/route');
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new NextRequest('http://localhost/api/summarize', {
    method: 'POST',
    headers: { 'content-type': 'application/json', host: 'localhost', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }));
const call = (method: 'GET' | 'DELETE', query: string, cookie: string) =>
  history[method](new NextRequest(`http://localhost/api/history${query}`, { method, headers: { cookie, host: 'localhost' } }));

describe('API', () => {
  it('saves a summary that only its owner can see, search and delete', async () => {
    const response = await post({ text: SAMPLE_EN });
    expect(response.status).toBe(200);
    const cookie = response.headers.get('set-cookie')!.split(';')[0];
    const { record, saved } = await response.json();
    expect(saved).toBe(true);

    const list = async (q: string, who = cookie) => (await (await call('GET', q, who)).json()).items;
    expect(await list('?q=rooftop')).toHaveLength(1);
    expect(await list('?q=submarine')).toHaveLength(0);
    expect(await list('', `visitor=${'a'.repeat(48)}`)).toHaveLength(0);

    await call('DELETE', `?id=${record.id}`, `visitor=${'a'.repeat(48)}`);
    expect(await list('')).toHaveLength(1);
    await call('DELETE', `?id=${record.id}`, cookie);
    expect(await list('')).toHaveLength(0);
  });

  it.each([
    ['bad JSON', '{', {}, 400],
    ['no input', {}, {}, 400],
    ['both inputs', { url: 'https://example.com', text: 'x' }, {}, 400],
    ['a private URL', { url: 'http://169.254.169.254/' }, {}, 400],
    ['another site', { text: SAMPLE_EN }, { origin: 'https://evil.example' }, 403],
    ['a form post', 'text=a', { 'content-type': 'application/x-www-form-urlencoded' }, 415],
    ['too much text', { text: 'word '.repeat(30_000) }, {}, 413],
  ])('rejects %s', async (_name, body, headers, status) => {
    const response = await post(body, headers as Record<string, string>);
    expect(response.status).toBe(status);
    expect((await response.json()).error).toBeTruthy();
  });

  it('limits how fast one address can ask', async () => {
    let status = 0;
    for (let i = 0; i < 16; i++) status = (await post({}, { 'x-real-ip': '203.0.113.9' })).status;
    expect(status).toBe(429);
  });
});

describe('FileStore', () => {
  it('replaces the same source, keeps concurrent saves and survives a restart', async () => {
    const file = path.join(dir, 'store.json');
    const store = new FileStore(file);
    const make = async (url: string) => ({ ...(await summarize({ text: SAMPLE_EN, length: 'short' }, '')).record, url });
    const records = await Promise.all([make('https://a.example/1'), make('https://a.example/2'), make('https://a.example/1')]);
    await Promise.all(records.map((r) => store.save('me', r)));
    expect(await new FileStore(file).list('me')).toHaveLength(2);
    expect(matches(records[0], 'ROOFTOP')).toBe(true);
    await store.clear('me');
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual([]);
  });

  it('recovers from a corrupt file', async () => {
    const file = path.join(dir, 'broken.json');
    await writeFile(file, '{not json');
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await new FileStore(file).list('me')).toEqual([]);
  });
});

describe('SupabaseStore (fake client)', () => {
  it('filters every read and delete by owner, and reports errors', async () => {
    const filters: string[][] = [];
    const chain: any = {
      select: () => chain, delete: () => chain, order: () => chain,
      eq: (column: string, value: string) => (filters.push([column, value]), chain),
      limit: async () => ({ data: [], error: null }),
      then: (done: (v: unknown) => void) => done({ error: null }),
      upsert: async () => ({ error: { message: 'boom' } }),
    };
    const store = new SupabaseStore({ from: () => chain } as never);
    await store.list('me');
    await store.remove('me', 'id1');
    await store.clear('me');
    expect(filters).toEqual([['owner', 'me'], ['owner', 'me'], ['id', 'id1'], ['owner', 'me']]);
    const { record } = await summarize({ text: SAMPLE_EN, length: 'short' }, '');
    await expect(store.save('me', record)).rejects.toThrow('boom');
  });
});
