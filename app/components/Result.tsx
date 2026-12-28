'use client';
import { useEffect, useState } from 'react';
import type { SummaryRecord } from '@/lib/types';
import { useReadAloud } from './useReadAloud';

const asText = (r: SummaryRecord, lang: 'en' | 'ur') => {
  const s = r[lang]!;
  return [s.title, '', s.summary, '', ...s.keyPoints.map((p) => `- ${p}`)].join('\n').trim();
};

function download(record: SummaryRecord) {
  const parts = (['en', 'ur'] as const)
    .filter((lang) => record[lang])
    .map((lang) => {
      const s = record[lang]!;
      return `# ${s.title}\n\n${s.summary}\n\n${s.keyPoints.map((p) => `- ${p}`).join('\n')}`;
    });
  if (record.url) parts.push(`Source: ${record.url}`);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([parts.join('\n\n---\n\n')], { type: 'text/markdown;charset=utf-8' }));
  link.download = 'summary.md';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export default function Result({ record }: { record: SummaryRecord }) {
  const [lang, setLang] = useState<'en' | 'ur'>(record.sourceLanguage);
  const [copied, setCopied] = useState('');
  const { supported, speaking, speak, stop, hasVoice } = useReadAloud();
  const summary = record[lang];
  const saved = Math.max(0, Math.round((record.wordCount - record.summaryWordCount) / 200));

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
    <article className="card p-5 sm:p-7" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Summary language" className="flex gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-800">
          <button role="tab" id="tab-en" aria-controls="summary-panel" aria-selected={lang === 'en'} className="tab" onClick={() => setLang('en')}>
            English
          </button>
          <button role="tab" id="tab-ur" aria-controls="summary-panel" aria-selected={lang === 'ur'} className="tab" onClick={() => setLang('ur')}>
            اردو
          </button>
        </div>
        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
          {record.engine === 'gemini' ? 'Written by Gemini' : 'Key sentences (offline)'}
        </span>
      </div>

      <dl className="mt-5 grid grid-cols-3 gap-2 text-center">
        {[
          ['Article', `${record.wordCount.toLocaleString()} words`],
          ['Summary', `${record.summaryWordCount.toLocaleString()} words`],
          ['Time saved', saved ? `about ${saved} min` : 'under 1 min'],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl bg-stone-100 px-2 py-3 dark:bg-stone-800">
            <dt className="text-xs uppercase tracking-wide text-stone-500 dark:text-stone-400">{label}</dt>
            <dd className="mt-1 text-sm font-semibold sm:text-base">{value}</dd>
          </div>
        ))}
      </dl>

      {record.notice && (
        <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          {record.notice}
        </p>
      )}

      <div id="summary-panel" role="tabpanel" aria-labelledby={`tab-${lang}`} className="mt-5">
        {summary ? (
          <div lang={lang} dir={lang === 'ur' ? 'rtl' : 'ltr'} className={lang === 'ur' ? 'urdu' : ''}>
            <h2 className="text-xl font-bold sm:text-2xl">{summary.title}</h2>
            <p className="mt-3 text-lg leading-relaxed [.urdu_&]:leading-[2.4]">{summary.summary}</p>
            {summary.keyPoints.length > 0 && (
              <ul className="mt-4 space-y-2 border-s-4 border-emerald-600 ps-4">
                {summary.keyPoints.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-stone-300 p-5 text-sm text-stone-600 dark:border-stone-700 dark:text-stone-400">
            <p>
              No {lang === 'ur' ? 'Urdu' : 'English'} version: translating needs a Gemini API key on the server.
              {record.glossary.length > 0 && ' Below are some key terms from a small built-in word list. This is not a translation.'}
            </p>
            {lang === 'ur' && record.glossary.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {record.glossary.map((g) => (
                  <li key={g.en} className="rounded-full bg-stone-100 px-3 py-1 dark:bg-stone-800">
                    {g.en} · <span lang="ur" className="urdu">{g.ur}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-stone-200 pt-4 dark:border-stone-800">
        {supported && (
          <button className="btn" disabled={!summary} onClick={() => (speaking ? stop() : speak(asText(record, lang).replace(/^- /gm, ''), lang))}>
            {speaking ? '■ Stop' : '▶ Read aloud'}
          </button>
        )}
        <button className="btn" disabled={!summary} onClick={copy}>
          {copied || 'Copy'}
        </button>
        <button className="btn" onClick={() => download(record)}>Download .md</button>
        {record.url && (
          <a className="btn" href={record.url} target="_blank" rel="noopener noreferrer">
            Open original
          </a>
        )}
      </div>
      {supported && summary && lang === 'ur' && !hasVoice('ur') && (
        <p className="mt-2 text-xs text-stone-500">
          No Urdu voice is installed on this device, so read aloud may be silent. Add one in your system language settings.
        </p>
      )}
    </article>
  );
}
