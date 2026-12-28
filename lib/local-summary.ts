/** Extractive summarizer: picks the most representative sentences, unchanged. Works offline. */
import { splitSentences } from './text';
import type { Length } from './types';

const STOP = new Set(
  `a about above after again against all also am an and any are as at be because been before being below between both but
  by can could did do does doing down during each even few for from further get had has have having he her here hers him
  his how i if in into is it its itself just like make many may me might more most much must my no nor not now of off on
  once one only or other our out over own same she should so some still such than that the their them then there these
  they this those through to too under until up very was way we were what when where which while who whom why will with
  would you your
  ہے ہیں تھا تھی تھے کا کی کے کو میں سے پر اور یا یہ وہ اس ان نے بھی تو ہی جو کہ لیے ساتھ ایک ہو کر کرنے کرتا کرتی کرتے
  رہا رہی رہے گا گی گے نہیں اپنے اپنی اپنا بہت کچھ کسی اگر لیکن جب تک ہم آپ سب`
    .split(/\s+/),
);

export function tokenize(sentence: string): string[] {
  return (sentence.toLowerCase().match(/[\p{L}\p{M}\p{N}]+(?:'[\p{L}]+)?/gu) ?? []).filter(
    (w) => w.length > 1 && !STOP.has(w),
  );
}

const SIZES: Record<Length, { summary: number; points: number }> = {
  short: { summary: 2, points: 2 },
  medium: { summary: 3, points: 3 },
  long: { summary: 5, points: 5 },
};

const overlap = (a: Set<string>, b: Set<string>) => {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared++;
  return shared / (a.size + b.size - shared);
};

export function localSummary(text: string, title: string, length: Length) {
  // Short lines without end punctuation are headings, not sentences.
  const all = splitSentences(text).slice(0, 600);
  const prose = all.filter((s) => s.length > 100 || /[.!?۔؟]["'”’)\]]?$/.test(s));
  const sentences = prose.length ? prose : all;
  const tokens = sentences.map(tokenize);
  const frequency = new Map<string, number>();
  for (const words of tokens) for (const w of words) frequency.set(w, (frequency.get(w) ?? 0) + 1);
  const max = Math.max(1, ...frequency.values());
  const titleWords = new Set(tokenize(title));

  const ranked = sentences
    .map((sentence, index) => {
      const words = tokens[index];
      const weight = words.reduce((sum, w) => sum + frequency.get(w)! / max, 0) / Math.sqrt(words.length || 1);
      const titleBonus = words.filter((w) => titleWords.has(w)).length * 0.15;
      const positionBonus = index === 0 ? 0.6 : index < 3 ? 0.2 : 0;
      // Fragments and run-on blocks read badly in a summary.
      const penalty = words.length < 4 || sentence.length > 450 ? 0.25 : 1;
      return { sentence, index, set: new Set(words), score: (weight + titleBonus + positionBonus) * penalty };
    })
    .sort((a, b) => b.score - a.score);

  const size = SIZES[length];
  // Never return most of a short article and call it a summary.
  const budget = Math.max(1, Math.min(size.summary + size.points, Math.ceil(sentences.length * 0.6)));
  const picked: typeof ranked = [];
  for (const candidate of ranked) {
    if (picked.length >= budget) break;
    if (picked.every((p) => overlap(p.set, candidate.set) < 0.6)) picked.push(candidate);
  }
  const inOrder = (list: typeof ranked) => [...list].sort((a, b) => a.index - b.index).map((s) => s.sentence);
  const summaryCount = Math.min(size.summary, picked.length);

  const chosen = new Set(picked.map((p) => p.index));
  // Capped so a very long article cannot bloat the stored record.
  const scores = new Map(ranked.map((r) => [r.index, r.score]));
  const top = Math.max(0.001, ranked[0]?.score ?? 0);
  const map = sentences.slice(0, 220).map((sentence, index) => ({
    words: Math.max(1, sentence.split(/\s+/).length),
    score: Math.round((scores.get(index)! / top) * 100) / 100,
    ...(chosen.has(index) ? { text: sentence.slice(0, 400) } : {}),
  }));

  return {
    map,
    summary: inOrder(picked.slice(0, summaryCount)).join(' '),
    keyPoints: inOrder(picked.slice(summaryCount)),
    keywords: [...frequency.entries()]
      .filter(([w]) => w.length > 3 && !/^\d+$/.test(w))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([w]) => w),
  };
}
