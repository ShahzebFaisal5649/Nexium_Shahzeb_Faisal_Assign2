import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isBlockedAddress, parsePublicUrl, safeFetch, type FetchOptions } from '@/lib/safe-fetch';

describe('isBlockedAddress', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '0.0.0.0', '100.64.0.1',
    '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fc00::1', 'fd12::1', '::ffff:127.0.0.1',
    '::ffff:7f00:1', '64:ff9b::a9fe:a9fe', '2002:7f00:1::', 'ff02::1', 'not-an-ip',
  ])('blocks %s', (address) => expect(isBlockedAddress(address)).toBe(true));

  it.each(['8.8.8.8', '93.184.215.14', '172.32.0.1', '2606:4700:4700::1111'])('allows %s', (address) =>
    expect(isBlockedAddress(address)).toBe(false));
});

describe('parsePublicUrl', () => {
  it.each([
    'file:///etc/passwd', 'ftp://example.com/a', 'javascript:alert(1)', 'http://localhost/', 'http://127.1/',
    'http://2130706433/', 'http://0x7f.0.0.1/', 'http://[::1]/', 'http://[::ffff:169.254.169.254]/',
    'http://169.254.169.254/latest', 'http://intranet/', 'http://db.internal/', 'http://printer.local./',
    'http://user:pw@example.com/', 'http://example.com:8080/', 'nonsense',
  ])('rejects %s', (url) => expect(() => parsePublicUrl(url)).toThrow());

  it('accepts a normal address', () => expect(parsePublicUrl(' https://example.com/post ').host).toBe('example.com'));
});

describe('safeFetch', () => {
  let server: http.Server;
  let port = 0;
  // Stand-in DNS: *.test names resolve to this machine, and only 127.0.0.1 counts as "public".
  const options: FetchOptions = {
    allowAnyPort: true,
    isBlocked: (a) => a !== '127.0.0.1',
    resolve: async (host) => [{ address: host === 'evil.test' ? '10.0.0.5' : '127.0.0.1', family: 4 }],
  };
  const at = (path: string, host = 'site.test') => `http://${host}:${port}${path}`;

  beforeAll(async () => {
    server = http.createServer((req, res) => {
      const html = { 'content-type': 'text/html; charset=utf-8' };
      if (req.url === '/ok') return res.writeHead(200, html).end('<p>hello</p>');
      if (req.url === '/redirect') return res.writeHead(302, { location: '/ok' }).end();
      if (req.url === '/to-internal') return res.writeHead(302, { location: 'http://10.0.0.5/admin' }).end();
      if (req.url === '/to-evil') return res.writeHead(302, { location: at('/ok', 'evil.test') }).end();
      if (req.url === '/to-file') return res.writeHead(302, { location: 'file:///etc/passwd' }).end();
      if (req.url === '/loop') return res.writeHead(302, { location: '/loop' }).end();
      if (req.url === '/image') return res.writeHead(200, { 'content-type': 'image/png' }).end('x');
      if (req.url === '/bomb') return res.writeHead(200, { ...html, 'content-encoding': 'gzip' }).end(gzipSync(Buffer.alloc(5_000_000)));
      if (req.url === '/slow') return void setTimeout(() => res.end(), 2000);
      res.writeHead(404, html).end();
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  it('reads a page and follows redirects', async () => {
    expect((await safeFetch(at('/redirect'), options)).body).toBe('<p>hello</p>');
  });
  it.each(['/to-internal', '/to-evil'])('refuses a redirect to a private address (%s)', async (path) => {
    await expect(safeFetch(at(path), options)).rejects.toThrow(/not a public website/);
  });
  it('refuses a redirect to another protocol', async () => {
    await expect(safeFetch(at('/to-file'), options)).rejects.toThrow(/http and https/);
  });
  it('refuses a name that resolves to a private address', async () => {
    await expect(safeFetch(at('/ok', 'evil.test'), options)).rejects.toThrow(/not a public website/);
  });
  it('refuses the real localhost by default', async () => {
    await expect(safeFetch(`http://127.0.0.1:${port}/ok`)).rejects.toThrow();
  });
  it.each([
    ['/loop', /Too many redirects/], ['/image', /not a web page/], ['/bomb', /too large/], ['/missing', /404/],
  ])('fails clearly for %s', async (path, message) => {
    await expect(safeFetch(at(path), options)).rejects.toThrow(message);
  });
  it('gives up on slow sites', async () => {
    await expect(safeFetch(at('/slow'), { ...options, timeoutMs: 200 })).rejects.toThrow(/too long/);
  });
});
