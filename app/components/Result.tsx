'use client';
import { useEffect, useState } from 'react';
import { download, markdown } from '@/lib/export';
import { minutesSaved } from '@/lib/insights';
import type { SummaryRecord } from '@/lib/types';
import { api, useLibrary } from './library';
import { useReadAloud } from './useReadAloud';

const asText = (r: SummaryRecord, lang: 'en' | 'ur') => {
  const s = r[lang]!;
  return [s.title, '', s.summary, '', ...s.keyPoints.map((p) => `- ${p}`)].join('\n').trim();
};

export default function Result({ record }: { record: SummaryRecord }) {
  const [lang, setLang] = useState<'en' | 'ur'>(record.sourceLanguage);
  const [copied, setCopied] = useState('');
  const [rate, setRate] = useState(1);
  const { supported, speaking, speak, stop, hasVoice } = useReadAloud();
  const [link, setLink] = useState('');
  const { user, items, toast, fail } = useLibrary();
  const summary = record[lang];
  const saved = Math.round(minutesSaved(record));
  const share = record.wordCount ? Math.min(100, Math.round((record.summaryWordCount / record.wordCount) * 100)) : 0;

  useEffect(() => stop, [lang, record.id, stop]);
  useEffect(() => setCopied(''), [lang]);

  async function publish() {
    try {
      const { token } = await api<{ token: string }>('/api/share', 'POST', { id: record.id });
      const address = `${window.location.origin}/s/${token}`;
      setLink(address);
      await navigator.clipboard.writeText(address).then(() => toast('Public link copied.'), () => {});
    } catch (e) {
      fail(e);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(asText(record, lang));
      setCopied('Copied');
    } catch {
      setCopied('Copy failed');
    }
  }

  return (
    <article className="card card-rule rise" aria-live="polite">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line">
        <div role="tablist" aria-label="Summary language" className="flex gap-5">
          <button role="tab" id="tab-en" aria-controls="summary-panel" aria-selected={lang === 'en'} className="tab" onClick={() => setLang('en')}>
            English
          </button>
          <button role="tab" id="tab-ur" aria-controls="summary-panel" aria-selected={lang === 'ur'} className="tab urdu !leading-8" onClick={() => setLang('ur')}>
            اردو
          </button>
        </div>
        <span className="pb-2 text-sm font-semibold text-accent">{record.engine === 'gemini' ? 'Written by Gemini' : 'Key sentences from the article'}</span>
      </div>

      {record.notice && <p className="note mt-4">{record.notice}</p>}

      <div id="summary-panel" role="tabpanel" aria-labelledby={`tab-${lang}`} className="mt-5">
        {summary ? (
          <div key={lang} lang={lang} dir={lang === 'ur' ? 'rtl' : 'ltr'} className={`rise ${lang === 'ur' ? 'urdu' : ''}`}>
            <h2 className={`break-words text-2xl sm:text-3xl ${lang === 'ur' ? '!leading-[2]' : 'leading-tight'}`}>{summary.title}</h2>
            <p className={`mt-4 max-w-[65ch] break-words text-lg ${lang === 'ur' ? 'leading-[2.4]' : 'dropcap leading-relaxed'}`}>{summary.summary}</p>
            {summary.keyPoints.length > 0 && (
              <ul className="points mt-5 max-w-[65ch]">
                {summary.keyPoints.map((point, i) => (
                  <li key={i}>{point}</li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="border border-dashed border-line p-5 text-base text-muted">
            <p>
              No {lang === 'ur' ? 'Urdu' : 'English'} version. Translation is not enabled for this summary.
              {record.glossary.length > 0 && ' These are some key terms from a small built-in word list, which is not a translation.'}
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

      <div className="mt-6">
        <div className="meter" role="img" aria-label={`The summary is ${share} percent of the article`}>
          <span style={{ width: `${Math.max(2, share)}%` }} />
        </div>
        <p className="mt-2 text-sm text-muted">
          {record.wordCount.toLocaleString()} words down to {record.summaryWordCount.toLocaleString()} ({share}% of the length).
          {saved ? ` About ${saved} min of reading saved.` : ''}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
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
        <button className="btn" onClick={() => download(markdown(record), 'summary.md')}>Download .md</button>
        {user && items.some((r) => r.id === record.id) && <button className="btn" onClick={publish}>Share link</button>}
        {record.url && (
          <a className="btn" href={record.url} target="_blank" rel="noopener noreferrer">Open original</a>
        )}
      </div>
      {link && (
        <p className="note mt-3 break-all">
          Anyone with this link can read this summary (not your tags or notes):{' '}
          <a className="link" href={link} target="_blank" rel="noopener">{link}</a>. Remove it in Settings.
        </p>
      )}
      {supported && summary && lang === 'ur' && !hasVoice('ur') && (
        <p className="mt-2 text-sm text-muted">
          No Urdu voice is installed on this device, so read aloud may be silent. Add one in your system language settings.
        </p>
      )}
    </article>
  );
}
