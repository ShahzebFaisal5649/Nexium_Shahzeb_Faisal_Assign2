'use client';
import { useEffect, useState } from 'react';
import type { SummaryRecord } from '@/lib/types';
import { useReadAloud } from './useReadAloud';

const asText = (r: SummaryRecord, lang: 'en' | 'ur') => {
  const s = r[lang]!;
  return [s.title, '', s.summary, '', ...s.keyPoints.map((p) => `- ${p}`)].join('\n').trim();
};

export function markdown(record: SummaryRecord) {
  const parts = (['en', 'ur'] as const)
    .filter((lang) => record[lang])
    .map((lang) => {
      const s = record[lang]!;
      return `# ${s.title}\n\n${s.summary}\n\n${s.keyPoints.map((p) => `- ${p}`).join('\n')}`;
    });
  if (record.url) parts.push(`Source: ${record.url}`);
  return parts.join('\n\n---\n\n');
}

export function saveMarkdown(text: string, name: string) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export default function Result({ record }: { record: SummaryRecord }) {
  const [lang, setLang] = useState<'en' | 'ur'>(record.sourceLanguage);
  const [copied, setCopied] = useState('');
  const [rate, setRate] = useState(1);
  const { supported, speaking, speak, stop, hasVoice } = useReadAloud();
  const summary = record[lang];
  const saved = Math.max(0, Math.round((record.wordCount - record.summaryWordCount) / 200));
  const share = record.wordCount ? Math.min(100, Math.round((record.summaryWordCount / record.wordCount) * 100)) : 0;

  useEffect(() => stop, [lang, record.id, stop]);
  useEffect(() => setCopied(''), [lang]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(asText(record, lang));
      setCopied('Copied');
    } catch {
      setCopied('Copy failed');
    }
  }

  return (
    <article className="border-t-2 border-ink pt-3" aria-live="polite">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-rule">
        <div role="tablist" aria-label="Summary language" className="flex gap-5">
          <button role="tab" id="tab-en" aria-controls="summary-panel" aria-selected={lang === 'en'} className="tab" onClick={() => setLang('en')}>
            English
          </button>
          <button role="tab" id="tab-ur" aria-controls="summary-panel" aria-selected={lang === 'ur'} className="tab urdu !leading-8" onClick={() => setLang('ur')}>
            اردو
          </button>
        </div>
        <span className="kicker pb-2">{record.engine === 'gemini' ? 'Written by Gemini' : 'Key sentences (offline)'}</span>
      </div>

      {record.notice && <p className="mt-4 border-s-4 border-mark bg-raised px-4 py-3 text-base">{record.notice}</p>}

      <div id="summary-panel" role="tabpanel" aria-labelledby={`tab-${lang}`} className="mt-5">
        {summary ? (
          <div lang={lang} dir={lang === 'ur' ? 'rtl' : 'ltr'} className={lang === 'ur' ? 'urdu' : ''}>
            <h2 className="text-2xl font-semibold leading-tight [.urdu_&]:font-[inherit] [.urdu_&]:leading-[2] sm:text-3xl">{summary.title}</h2>
            <p className="mt-4 max-w-[65ch] font-serif text-lg leading-relaxed [.urdu_&]:font-[inherit] [.urdu_&]:leading-[2.4]">{summary.summary}</p>
            {summary.keyPoints.length > 0 && (
              <ul className="mt-5 max-w-[65ch] list-disc space-y-2 ps-5 marker:text-accent">
                {summary.keyPoints.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="border border-dashed border-rule p-5 text-base text-muted">
            <p>
              No {lang === 'ur' ? 'Urdu' : 'English'} version: translating needs a Gemini API key on the server.
              {record.glossary.length > 0 && ' Below are some key terms from a small built-in word list. This is not a translation.'}
            </p>
            {lang === 'ur' && record.glossary.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1">
                {record.glossary.map((g) => (
                  <li key={g.en}>
                    {g.en} · <span lang="ur" className="urdu text-ink">{g.ur}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <p className="mt-5 text-sm text-muted">
        {record.wordCount.toLocaleString()} words down to {record.summaryWordCount.toLocaleString()} ({share}% of the length).
        {saved ? ` About ${saved} min of reading saved.` : ''}
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-rule pt-4">
        {supported && (
          <>
            <button className="btn" disabled={!summary} onClick={() => (speaking ? stop() : speak(asText(record, lang).replace(/^- /gm, ''), lang, rate))}>
              {speaking ? 'Stop reading' : 'Read aloud'}
            </button>
            <select aria-label="Reading speed" className="field !w-auto !py-2 text-sm" value={rate} onChange={(e) => { stop(); setRate(Number(e.target.value)); }}>
              <option value={0.8}>Slow</option>
              <option value={1}>Normal</option>
              <option value={1.3}>Fast</option>
            </select>
          </>
        )}
        <button className="btn" disabled={!summary} onClick={copy}>{copied || 'Copy'}</button>
        <button className="btn" onClick={() => saveMarkdown(markdown(record), 'summary.md')}>Download .md</button>
        {record.url && (
          <a className="btn" href={record.url} target="_blank" rel="noopener noreferrer">Open original</a>
        )}
      </div>
      {supported && summary && lang === 'ur' && !hasVoice('ur') && (
        <p className="mt-2 text-sm text-muted">
          No Urdu voice is installed on this device, so read aloud may be silent. Add one in your system language settings.
        </p>
      )}
    </article>
  );
}
