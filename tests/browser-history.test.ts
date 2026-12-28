import { describe, expect, it } from 'vitest';
import { mergeHistory, readLocal, searchHistory, writeLocal } from '@/lib/browser-history';
import { localSummary } from '@/lib/local-summary';
import type { SummaryRecord } from '@/lib/types';

const record = (id: string, url: string | null, createdAt: string, title = 'Garden') =>
  ({ id, url, createdAt, title, en: { title, summary: `About ${title}`, keyPoints: [] }, ur: null }) as unknown as SummaryRecord;

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

describe('browser history', () => {
  it('keeps the newest entry for each article', () => {
    const merged = mergeHistory(
      [record('old', 'https://a.test/x', '2026-01-01')],
      [record('new', 'https://a.test/x', '2026-02-01'), record('other', null, '2026-01-15', 'Library')],
    );
    expect(merged.map((r) => r.id)).toEqual(['new', 'other']);
  });

  it('survives damaged or missing storage', () => {
    const storage = memory();
    expect(readLocal(storage)).toEqual([]);
    storage.setItem('blog-summarizer:history', '{broken');
    expect(readLocal(storage)).toEqual([]);
    writeLocal(storage, [record('a', null, '2026-01-01')]);
    expect(readLocal(storage)).toHaveLength(1);
  });

  it('searches titles and summaries', () => {
    const items = [record('a', null, '2026-01-01'), record('b', null, '2026-01-02', 'Library')];
    expect(searchHistory(items, 'libr').map((r) => r.id)).toEqual(['b']);
  });
});

describe('sentence map', () => {
  it('has one mark per sentence and keeps text only for picked ones', () => {
    const text = Array.from({ length: 12 }, (_, i) => `Sentence number ${i} talks about the garden and its water supply.`).join(' ');
    const { map, summary } = localSummary(text, 'Garden', 'short');
    expect(map).toHaveLength(12);
    const picked = map.filter((m) => m.text);
    expect(picked.length).toBeGreaterThan(0);
    expect(picked.length).toBeLessThan(12);
    expect(summary).toContain(picked[0].text!);
  });
});
