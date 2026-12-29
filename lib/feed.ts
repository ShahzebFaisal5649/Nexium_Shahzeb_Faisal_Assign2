/** Reads RSS 2.0, RSS 1.0 and Atom feeds. Only titles, links, dates and short teasers are kept. */
import { UserError } from './errors';
import { safeFetch, type FetchOptions } from './safe-fetch';

export interface FeedEntry {
  title: string;
  url: string;
  published: string | null;
  teaser: string;
}
export interface Feed {
  url: string;
  title: string;
  entries: FeedEntry[];
}

export const FEED_ENTRIES = 15;
const TYPES = /^(text\/|application\/(rss\+xml|atom\+xml|rdf\+xml|xml|xhtml\+xml))/;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

const decode = (text: string) =>
  text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, code: string) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? all;
    const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });

// A feed is untrusted and can be megabytes of unclosed tags, so nothing here scans
// forward from every opening tag: that would take quadratic time.

/** The inside of each <name> element, in order. Stops at the first one that never closes. */
function elements(xml: string, name: string, most: number): string[] {
  const open = new RegExp(`<${name}(?=[\\s/>])[^<>]*>`, 'gi');
  const close = new RegExp(`</${name}\\s*>`, 'gi');
  const found: string[] = [];
  while (found.length < most) {
    const start = open.exec(xml);
    if (!start) break;
    if (start[0].endsWith('/>')) continue;
    close.lastIndex = open.lastIndex;
    const end = close.exec(xml);
    if (!end) break;
    found.push(xml.slice(open.lastIndex, end.index));
    open.lastIndex = close.lastIndex;
  }
  return found;
}

/** Removes everything from each `from` to the next `to`; `keep` leaves what was between. */
function cut(text: string, from: string, to: string, keep: boolean) {
  const lower = text.toLowerCase();
  let out = '';
  let at = 0;
  for (;;) {
    const start = lower.indexOf(from, at);
    const end = start < 0 ? -1 : lower.indexOf(to, start + from.length);
    if (end < 0) return out + text.slice(at);
    out += text.slice(at, start) + (keep ? text.slice(start + from.length, end) : ' ');
    at = end + to.length;
  }
}

/** Text of a feed field: unwraps CDATA, decodes entities and drops any markup inside. */
const plain = (raw: string) =>
  decode(cut(cut(decode(cut(raw.slice(0, 20_000), '<![cdata[', ']]>', true)), '<script', '</script>', false), '<style', '</style>', false)
    .replace(/<[^<>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

const field = (block: string, names: string[]) => {
  for (const name of names) {
    const [found] = elements(block, name, 1);
    if (found !== undefined) return found;
  }
  return '';
};

const attribute = (tag: string, name: string) => new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag)?.slice(2).find((v) => v !== undefined);

function webLink(value: string | undefined, base: string) {
  if (!value) return null;
  try {
    const url = new URL(decode(value.trim()), base);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.href.length <= 2048 ? url.href : null;
  } catch {
    return null;
  }
}

export function parseFeed(xml: string, base: string): Feed | null {
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml.slice(0, 2000))) return null;
  const items = elements(xml, 'item', 60);
  const blocks = items.length ? items : elements(xml, 'entry', 60);
  const first = xml.search(/<(item|entry)[\s>]/i);
  const head = xml.slice(0, first < 0 ? 4000 : first);
  const entries: FeedEntry[] = [];
  for (const block of blocks) {
    if (entries.length >= FEED_ENTRIES) break;
    // Atom puts the address in an attribute; prefer the page itself over "self" or "replies".
    const links = block.match(/<link\s[^<>]*>/gi) ?? [];
    const atom = links.find((l) => (attribute(l, 'rel') ?? 'alternate') === 'alternate');
    const url = webLink(atom && attribute(atom, 'href'), base) ?? webLink(plain(field(block, ['link'])), base);
    if (!url) continue;
    const date = new Date(plain(field(block, ['pubDate', 'published', 'updated', 'dc:date'])));
    const teaser = plain(field(block, ['description', 'summary', 'content:encoded', 'content']));
    entries.push({
      url,
      title: plain(field(block, ['title'])).slice(0, 250) || url,
      published: Number.isNaN(date.getTime()) ? null : date.toISOString(),
      teaser: teaser.length > 220 ? `${teaser.slice(0, 220).replace(/\s+\S*$/, '')}…` : teaser,
    });
  }
  return { url: base, title: plain(field(head, ['title'])).slice(0, 120) || new URL(base).hostname, entries };
}

/** The feed a web page advertises in its head, if any. */
export function discoverFeed(html: string, base: string): string | null {
  for (const tag of html.slice(0, 200_000).match(/<link\s[^<>]*>/gi) ?? []) {
    if (/\balternate\b/i.test(attribute(tag, 'rel') ?? '') && /(rss|atom)\+xml/i.test(attribute(tag, 'type') ?? '')) {
      const url = webLink(attribute(tag, 'href'), base);
      if (url) return url;
    }
  }
  return null;
}

/** Accepts a feed address or the address of a blog that names its feed. */
export async function readFeed(address: string, options: FetchOptions = {}): Promise<Feed> {
  const want = { ...options, types: TYPES, accept: 'application/rss+xml,application/atom+xml,application/xml;q=0.9,text/html;q=0.8' };
  let page = await safeFetch(address, want);
  let feed = parseFeed(page.body, page.url);
  if (!feed) {
    const found = discoverFeed(page.body, page.url);
    if (found) {
      page = await safeFetch(found, want);
      feed = parseFeed(page.body, page.url);
    }
  }
  if (!feed) throw new UserError('No RSS or Atom feed was found at that address.', 422);
  return feed;
}
