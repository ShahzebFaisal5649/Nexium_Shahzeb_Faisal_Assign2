/** Everything the library, compare and statistics screens work out from saved summaries. */
import { tokenize } from './local-summary';
import type { Meta, SummaryRecord } from './types';

export const WORDS_PER_MINUTE = 200;
export const EMPTY_META: Meta = { tags: [], collection: null, note: '', starred: false, read: false };
export const metaOf = (r: SummaryRecord): Meta => ({ ...EMPTY_META, ...r.meta });

export const minutesSaved = (r: SummaryRecord) =>
  Math.max(0, (r.wordCount - r.summaryWordCount) / WORDS_PER_MINUTE);

export function siteOf(r: SummaryRecord) {
  if (!r.url) return 'Pasted text';
  try {
    return new URL(r.url).hostname.replace(/^www\./, '');
  } catch {
    return 'Web page';
  }
}

const tally = (values: string[]) => {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};

export const tagCounts = (items: SummaryRecord[]) => tally(items.flatMap((r) => r.meta?.tags ?? []));

/** Monday 00:00 local time of the week a date falls in. */
export function weekStart(date: Date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

export function stats(items: SummaryRecord[], now = new Date()) {
  const weeks = Array.from({ length: 8 }, (_, i) => {
    const start = weekStart(now);
    start.setDate(start.getDate() - (7 - i) * 7);
    return { start, count: 0 };
  });
  const days = new Set<string>();
  for (const r of items) {
    const at = new Date(r.createdAt);
    days.add(at.toDateString());
    const week = weekStart(at).getTime();
    const bucket = weeks.find((w) => w.start.getTime() === week);
    if (bucket) bucket.count++;
  }
  // Consecutive days with a summary, ending today or yesterday.
  let streak = 0;
  const day = new Date(now);
  if (!days.has(day.toDateString())) day.setDate(day.getDate() - 1);
  while (days.has(day.toDateString())) {
    streak++;
    day.setDate(day.getDate() - 1);
  }
  return {
    count: items.length,
    wordsIn: items.reduce((n, r) => n + r.wordCount, 0),
    wordsOut: items.reduce((n, r) => n + r.summaryWordCount, 0),
    minutes: Math.round(items.reduce((n, r) => n + minutesSaved(r), 0)),
    read: items.filter((r) => r.meta?.read).length,
    urdu: items.filter((r) => r.sourceLanguage === 'ur').length,
    weeks,
    streak,
    sites: tally(items.map(siteOf)).slice(0, 6),
    tags: tagCounts(items).slice(0, 8),
  };
}

const termsOf = (r: SummaryRecord) => {
  const main = (r.sourceLanguage === 'ur' ? r.ur : r.en) ?? r.en ?? r.ur!;
  const counts = new Map<string, number>();
  const text = [r.title, main.summary, ...main.keyPoints, ...(r.map ?? []).map((m) => m.text ?? '')].join(' ');
  for (const w of tokenize(text)) if (w.length > 3 && !/^\d+$/.test(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  return counts;
};

/** Key words the summaries have in common, and the ones only one of them uses. */
export function compareTerms(records: SummaryRecord[]) {
  const sets = records.map(termsOf);
  const all = new Set(sets.flatMap((s) => [...s.keys()]));
  const shared = [...all].filter((w) => sets.every((s) => s.has(w)));
  const weight = (w: string) => sets.reduce((n, s) => n + (s.get(w) ?? 0), 0);
  return {
    shared: shared.sort((a, b) => weight(b) - weight(a)).slice(0, 18),
    overlap: all.size ? Math.round((shared.length / all.size) * 100) : 0,
    only: sets.map((own, i) =>
      [...own.keys()]
        .filter((w) => sets.every((s, j) => j === i || !s.has(w)))
        .sort((a, b) => own.get(b)! - own.get(a)!)
        .slice(0, 10),
    ),
  };
}
