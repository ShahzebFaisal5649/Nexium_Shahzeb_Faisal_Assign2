/**
 * Fetching of visitor-supplied URLs.
 *
 * The address check runs inside the socket's own DNS lookup, so the address that is
 * checked is the address that is connected to (no DNS rebinding window). Every
 * redirect hop is validated again.
 */
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { pipeline, Readable, Transform } from 'node:stream';
import zlib from 'node:zlib';
import { UserError } from './errors';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 12_000;

const v4Blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) v4Blocked.addSubnet(net, prefix, 'ipv4');

const v6Global = new BlockList();
v6Global.addSubnet('2000::', 3, 'ipv6');
const v6Special = new BlockList();
v6Special.addSubnet('2001::', 23, 'ipv6');
v6Special.addSubnet('2001:db8::', 32, 'ipv6');
v6Special.addSubnet('2002::', 16, 'ipv6');
v6Special.addSubnet('3fff::', 20, 'ipv6');

export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return v4Blocked.check(address, 'ipv4');
  // IPv6: allow only public global unicast. This rejects loopback, link-local,
  // unique-local, IPv4-mapped and NAT64 addresses.
  if (family === 6) return !v6Global.check(address, 'ipv6') || v6Special.check(address, 'ipv6');
  return true;
}

export interface FetchOptions {
  /** Overridable for tests only; the API never passes these. */
  resolve?: (host: string) => Promise<{ address: string; family: number }[]>;
  isBlocked?: (address: string) => boolean;
  allowAnyPort?: boolean;
  timeoutMs?: number;
  maxBytes?: number;
  /** Content types to accept; web pages and text by default. */
  types?: RegExp;
  accept?: string;
}

const NOT_PUBLIC = 'That address is not a public website, so it cannot be fetched.';

export function parsePublicUrl(input: string, options: FetchOptions = {}): URL {
  const blocked = options.isBlocked ?? isBlockedAddress;
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new UserError('Enter a full web address, for example https://example.com/blog/post');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UserError('Only http and https addresses are supported.');
  }
  if (url.username || url.password) throw new UserError('Addresses with a username or password are not allowed.');
  if (url.port && !options.allowAnyPort) throw new UserError('Only the standard web ports are supported.');
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (isIP(host)) {
    if (blocked(host)) throw new UserError(NOT_PUBLIC);
  } else if (!host.includes('.') || /\.(localhost|local|internal|home\.arpa|lan)$/i.test(host)) {
    throw new UserError(NOT_PUBLIC);
  }
  return url;
}

function guardedLookup(options: FetchOptions) {
  const resolve = options.resolve ?? ((host: string) => dns.promises.lookup(host, { all: true }));
  const blocked = options.isBlocked ?? isBlockedAddress;
  return (hostname: string, lookupOptions: { all?: boolean }, callback: (...args: any[]) => void) => {
    resolve(hostname).then(
      (addresses) => {
        if (!addresses.length || addresses.some((a) => blocked(a.address))) {
          callback(new UserError(NOT_PUBLIC));
        } else if (lookupOptions.all) {
          callback(null, addresses);
        } else {
          callback(null, addresses[0].address, addresses[0].family);
        }
      },
      () => callback(new UserError('That website could not be found. Check the address.')),
    );
  };
}

function requestOnce(url: URL, options: FetchOptions, signal: AbortSignal): Promise<http.IncomingMessage> {
  const client = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = client.request(
      url,
      {
        agent: false,
        signal,
        lookup: guardedLookup(options) as never,
        headers: {
          'user-agent': 'BlogSummarizer/2.0',
          accept: options.accept ?? 'text/html,application/xhtml+xml,text/plain;q=0.8',
          'accept-encoding': 'gzip, br',
        },
      },
      resolve,
    );
    req.on('error', reject);
    req.end();
  });
}

async function readBody(res: http.IncomingMessage, maxBytes: number): Promise<Buffer> {
  const encoding = String(res.headers['content-encoding'] ?? '').toLowerCase();
  let stream: Readable = res;
  if (encoding === 'gzip' || encoding === 'br') {
    const decoder: Transform = encoding === 'gzip' ? zlib.createGunzip() : zlib.createBrotliDecompress();
    stream = pipeline(res, decoder, () => {});
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    size += chunk.length;
    // The limit applies after decompression, so compression bombs are cut off too.
    if (size > maxBytes) throw new UserError('That page is too large to summarize.', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function decode(body: Buffer, contentType: string): string {
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(body.subarray(0, 4096).toString('latin1'))?.[1] ??
    'utf-8';
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder('utf-8').decode(body);
  }
}

export interface FetchedPage {
  url: string;
  contentType: string;
  body: string;
}

export async function safeFetch(input: string, options: FetchOptions = {}): Promise<FetchedPage> {
  const signal = AbortSignal.timeout(options.timeoutMs ?? TIMEOUT_MS);
  let url = parsePublicUrl(input, options);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res = await requestOnce(url, options, signal);
      const status = res.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
        res.destroy();
        url = parsePublicUrl(new URL(res.headers.location, url).href, options);
        continue;
      }
      if (status !== 200) {
        res.destroy();
        const why =
          status === 404 ? 'The page was not found (404).'
          : status === 401 || status === 403 ? 'The website refused automated access. Paste the article text instead.'
          : `The website answered with status ${status}.`;
        throw new UserError(why, 422);
      }
      const contentType = String(res.headers['content-type'] ?? '').toLowerCase();
      if (!(options.types ?? /^(text\/html|application\/xhtml\+xml|text\/plain)/).test(contentType)) {
        res.destroy();
        throw new UserError('That address is not a web page or text file.', 422);
      }
      const body = await readBody(res, options.maxBytes ?? MAX_BYTES);
      return { url: url.href, contentType, body: decode(body, contentType) };
    }
    throw new UserError('Too many redirects.', 422);
  } catch (error) {
    if (error instanceof UserError) throw error;
    if (signal.aborted) throw new UserError('The website took too long to answer.', 504);
    throw new UserError('Could not fetch that page. The website may be down or blocking requests.', 502);
  }
}
