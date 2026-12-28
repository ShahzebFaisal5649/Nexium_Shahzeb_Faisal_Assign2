import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLE_EN, EXAMPLE_UR } from '@/lib/examples';
import { extractArticle } from '@/lib/extract';
import { glossaryFor } from '@/lib/glossary';
import { localSummary } from '@/lib/local-summary';
import { summarize } from '@/lib/pipeline';
import { detectLanguage, splitSentences } from '@/lib/text';

afterEach(() => vi.unstubAllGlobals());

const sentence = 'The garden team waters the tomato plants every morning before work begins.';

describe('extractArticle', () => {
  const html = `<html><head><title>Fallback</title><meta property="og:title" content="Real &amp; Title">
    <meta name="author" content="A. Writer"><meta property="article:published_time" content="not a date"></head>
    <body><nav><p>Home About</p></nav><article><h1>Heading</h1>${`<p>${sentence}</p>`.repeat(6)}
<p>Cited claim.[12]</p>
    <div class="share-buttons"><p>Share this now</p></div><script>alert(1)</script></article>
    <footer><p>Copyright</p></footer></body></html>`;

  it('keeps the article and drops navigation, scripts and share boxes', () => {
    const article = extractArticle(html);
    expect(article.title).toBe('Real & Title');
    expect(article.author).toBe('A. Writer');
    expect(article.published).toBeNull();
    expect(article.text).toContain('garden team');
    expect(article.text).not.toMatch(/Home|Copyright|alert|Share this|\[12\]/);
  });

  it('keeps pages that have no paragraph tags', () => {
    expect(extractArticle(`<body><div>${sentence.repeat(5)}</div></body>`).text).toContain('garden team');
  });

  it('survives very deeply nested markup', () => {
    const deep = '<div>'.repeat(5000) + sentence.repeat(5) + '</div>'.repeat(5000);
    expect(extractArticle(deep).text).toContain('garden team');
  });
});

describe('text helpers', () => {
  it('detects Urdu and English', () => {
    expect(detectLanguage(EXAMPLE_UR)).toBe('ur');
    expect(detectLanguage(EXAMPLE_EN)).toBe('en');
  });
  it('splits Urdu sentences and keeps abbreviations together', () => {
    expect(splitSentences('یہ پہلا ہے۔ یہ دوسرا ہے۔')).toHaveLength(2);
    expect(splitSentences('Dr. Khan arrived. She spoke.')).toEqual(['Dr. Khan arrived.', 'She spoke.']);
  });
});

describe('localSummary', () => {
  it('returns unchanged sentences from the article, fewer than the original', () => {
    const { summary, keyPoints } = localSummary(EXAMPLE_EN, 'rooftop garden', 'medium');
    const original = splitSentences(EXAMPLE_EN);
    const chosen = [...splitSentences(summary), ...keyPoints];
    expect(chosen.every((s) => original.includes(s))).toBe(true);
    expect(chosen.length).toBeLessThan(original.length);
  });
  it('gets longer with the length setting', () => {
    const size = (l: 'short' | 'long') => localSummary(EXAMPLE_EN, '', l).summary.length;
    expect(size('long')).toBeGreaterThan(size('short'));
  });
  it('only looks up words that are in the list', () => {
    expect(glossaryFor(['plants', 'constructor', 'zzz'])).toEqual([{ en: 'plant', ur: 'پودا' }]);
  });
});

describe('summarize without a key', () => {
  it('gives an English extract and no invented Urdu', async () => {
    const { record } = await summarize({ text: EXAMPLE_EN, length: 'medium' }, '');
    expect(record).toMatchObject({ engine: 'local', sourceLanguage: 'en', ur: null });
    expect(record.title).toBe('How a rooftop garden cooled one small office');
    expect(record.notice).toMatch(/cannot translate into Urdu/);
    expect(record.summaryWordCount).toBeLessThan(record.wordCount);
  });
  it('summarizes Urdu text in Urdu', async () => {
    const { record } = await summarize({ text: EXAMPLE_UR, length: 'short' }, '');
    expect(record.en).toBeNull();
    expect(detectLanguage(record.ur!.summary)).toBe('ur');
  });
  it('rejects text that is too short', async () => {
    await expect(summarize({ text: 'too short', length: 'short' }, '')).rejects.toThrow(/at least 40 words/);
  });
});

describe('summarize with Gemini (mocked)', () => {
  const part = { title: 't', summary: 's', keyPoints: ['p'] };
  const reply = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }));

  it('returns both languages and keeps the key out of the URL', async () => {
    const fetchMock = vi.fn(async () => reply(JSON.stringify({ en: part, ur: part })));
    vi.stubGlobal('fetch', fetchMock);
    const { record } = await summarize({ text: EXAMPLE_EN, length: 'medium' }, 'test-key');
    expect(record).toMatchObject({ engine: 'gemini', en: part, ur: part, notice: null });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain('test-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
  });
  it.each([
    ['an error status', () => new Response('quota', { status: 429 })],
    ['broken JSON', () => reply('{oops')],
    ['the wrong shape', () => reply('{"en":1}')],
  ])('falls back honestly on %s', async (_name, response) => {
    vi.stubGlobal('fetch', vi.fn(async () => response()));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { record } = await summarize({ text: EXAMPLE_EN, length: 'medium' }, 'test-key');
    expect(record.engine).toBe('local');
    expect(record.notice).toMatch(/could not be reached/);
  });
});
