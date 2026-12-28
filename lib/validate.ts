/** Checks data sent by the browser before it is stored. Returns clean copies only. */
import type { LanguageSummary, Meta, SentenceMark, SummaryRecord } from './types';

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);

export const ID = /^[A-Za-z0-9-]{1,64}$/;

export function cleanMeta(value: unknown): Meta {
  const v = obj(value);
  const tags = Array.isArray(v.tags) ? v.tags : [];
  return {
    tags: [...new Set(tags.map((t) => str(t, 30).trim().toLowerCase()).filter(Boolean))].slice(0, 12),
    collection: typeof v.collection === 'string' && ID.test(v.collection) ? v.collection : null,
    note: str(v.note, 4000),
    starred: v.starred === true,
    read: v.read === true,
  };
}

function language(value: unknown): LanguageSummary | null {
  const v = obj(value);
  const summary = str(v.summary, 8000);
  if (!summary.trim()) return null;
  const points = Array.isArray(v.keyPoints) ? v.keyPoints : [];
  return { title: str(v.title, 300), summary, keyPoints: points.slice(0, 12).map((p) => str(p, 1200)).filter(Boolean) };
}

const webAddress = (v: unknown) => (typeof v === 'string' && /^https?:\/\/\S+$/i.test(v) && v.length <= 2048 ? v : null);
const date = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);

export function cleanRecord(value: unknown): SummaryRecord | null {
  const v = obj(value);
  const en = language(v.en);
  const ur = language(v.ur);
  const id = str(v.id, 65);
  const createdAt = date(v.createdAt);
  if (!ID.test(id) || !createdAt || !(en || ur)) return null;
  const map: SentenceMark[] = (Array.isArray(v.map) ? v.map : []).slice(0, 220).map((m) => {
    const mark = obj(m);
    return {
      words: Math.max(1, Math.min(2000, count(mark.words))),
      ...(typeof mark.score === 'number' ? { score: Math.max(0, Math.min(1, mark.score)) } : {}),
      ...(typeof mark.text === 'string' ? { text: mark.text.slice(0, 400) } : {}),
    };
  });
  const glossary = (Array.isArray(v.glossary) ? v.glossary : []).slice(0, 30).map((g) => ({ en: str(obj(g).en, 60), ur: str(obj(g).ur, 60) }));
  return {
    id,
    createdAt,
    url: webAddress(v.url),
    sourceLanguage: v.sourceLanguage === 'ur' ? 'ur' : 'en',
    engine: v.engine === 'gemini' ? 'gemini' : 'local',
    title: str(v.title, 300) || 'Untitled article',
    author: str(v.author, 100) || null,
    published: date(v.published),
    wordCount: count(v.wordCount),
    summaryWordCount: count(v.summaryWordCount),
    en,
    ur,
    glossary,
    notice: str(v.notice, 500) || null,
    ...(map.length ? { map } : {}),
  };
}
