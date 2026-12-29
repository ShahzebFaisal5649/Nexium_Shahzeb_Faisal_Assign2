'use client';
/** Your saved summaries laid out as a newspaper front page, to print or save as a PDF. */
import Link from 'next/link';
import { useState } from 'react';
import { metaOf, siteOf, weekStart } from '@/lib/insights';
import type { SummaryRecord } from '@/lib/types';
import { useLibrary } from '../../components/library';
import { day, Empty, Loading } from '../../components/ui';

const MOST = 9;

function Story({ record, language, lead }: { record: SummaryRecord; language: string; lead?: boolean }) {
  const lang = language === 'own' || !record[language as 'en' | 'ur'] ? record.sourceLanguage : (language as 'en' | 'ur');
  const s = (record[lang] ?? record.en ?? record.ur)!;
  const urdu = s === record.ur;
  return (
    <article className={lead ? 'mb-5 border-b border-ink pb-5' : 'edition-story'} lang={urdu ? 'ur' : 'en'} dir={urdu ? 'rtl' : 'ltr'}>
      <h3 className={`break-words ${lead ? 'h2' : 'h3'} ${urdu ? 'urdu !font-bold' : ''}`}>{s.title}</h3>
      <p className="mt-1 font-sans text-[11px] font-bold uppercase tracking-[0.1em] text-muted" dir="ltr">
        {siteOf(record)} · {record.wordCount.toLocaleString()} words
      </p>
      <div className={lead ? 'edition-cols mt-3 md:columns-2 print:columns-2' : 'mt-2'}>
        <p className={`break-words ${urdu ? 'urdu' : 'dropcap'}`}>{s.summary}</p>
        {s.keyPoints.length > 0 && (
          <ul className={`points mt-3 text-base ${urdu ? 'urdu' : ''}`}>
            {s.keyPoints.slice(0, lead ? 5 : 3).map((p, i) => <li key={i}>{p}</li>)}
          </ul>
        )}
      </div>
    </article>
  );
}

export default function Edition() {
  const { ready, items, collections } = useLibrary();
  const [pick, setPick] = useState('unread');
  const [language, setLanguage] = useState('own');

  const week = weekStart(new Date()).getTime();
  const chosen = items
    .filter((r) => {
      const meta = metaOf(r);
      if (pick === 'unread') return !meta.read;
      if (pick === 'starred') return meta.starred;
      if (pick === 'week') return new Date(r.createdAt).getTime() >= week;
      if (pick === 'all') return true;
      return meta.collection === pick;
    })
    .slice(0, MOST);
  const [lead, ...rest] = chosen;

  return (
    <div className="page">
      <div className="page-head no-print">
        <h1>Front page</h1>
        {items.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <select className="field !w-auto !py-2 text-sm" aria-label="Which summaries" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="unread">Unread</option>
              <option value="starred">Starred</option>
              <option value="week">Saved this week</option>
              <option value="all">Newest</option>
              {collections.map((c) => <option key={c.id} value={c.id}>Collection: {c.name}</option>)}
            </select>
            <select className="field !w-auto !py-2 text-sm" aria-label="Language" value={language} onChange={(e) => setLanguage(e.target.value)}>
              <option value="own">Each article&apos;s language</option>
              <option value="en">English where there is one</option>
              <option value="ur">Urdu where there is one</option>
            </select>
            <button className="btn-primary !min-h-10 !px-4" disabled={!lead} onClick={() => window.print()}>Print or save as PDF</button>
          </div>
        )}
      </div>

      {!ready ? (
        <Loading />
      ) : !items.length ? (
        <Empty title="Nothing to print yet">
          <p>Save a few summaries and they can be laid out as your own front page.</p>
          <Link href="/app" className="btn-primary mt-5">Summarize an article</Link>
        </Empty>
      ) : !lead ? (
        <Empty title="No summaries match">
          <p>Choose another set of summaries above.</p>
        </Empty>
      ) : (
        <div className="edition rise" key={`${pick}${language}`}>
          <header className="edition-head mb-5 pb-3">
            <p className="font-head text-4xl font-black sm:text-6xl">The Reading Edition</p>
            <p className="mt-2 flex flex-wrap justify-center gap-x-5 border-t border-ink pt-2 font-sans text-[11px] font-bold uppercase tracking-[0.14em]">
              <span>{day(new Date().toISOString())}</span>
              <span>{chosen.length} {chosen.length === 1 ? 'story' : 'stories'}</span>
              <span>{Math.max(1, Math.round(chosen.reduce((n, r) => n + r.summaryWordCount, 0) / 200))} min to read</span>
            </p>
          </header>
          <Story record={lead!} language={language} lead />
          <div className={`edition-cols ${rest.length > 1 ? 'md:columns-2 lg:columns-3 print:columns-2' : ''}`}>
            {rest.map((r) => <Story key={r.id} record={r} language={language} />)}
          </div>
        </div>
      )}
    </div>
  );
}
