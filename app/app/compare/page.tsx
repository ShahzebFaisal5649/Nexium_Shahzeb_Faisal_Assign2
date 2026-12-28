'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { compareTerms, siteOf } from '@/lib/insights';
import { useLibrary } from '../../components/library';
import { Empty, Loading } from '../../components/ui';

export default function Compare() {
  const { ready, items } = useLibrary();
  const [ids, setIds] = useState<string[]>(['', '', '']);

  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get('ids')?.split(',') ?? [];
    if (asked.length) setIds([asked[0] ?? '', asked[1] ?? '', asked[2] ?? '']);
  }, []);
  // With nothing asked for, start from the two newest.
  useEffect(() => {
    if (ready && items.length >= 2) {
      setIds((now) => (now.some((id) => items.some((r) => r.id === id)) ? now : [items[0].id, items[1].id, '']));
    }
  }, [ready, items]);

  const chosen = ids.flatMap((id) => items.filter((r) => r.id === id));
  const terms = chosen.length >= 2 ? compareTerms(chosen) : null;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Compare</h1>
      </div>
      {!ready ? (
        <Loading />
      ) : items.length < 2 ? (
        <Empty title="Two summaries are needed">
          <p>Save at least two articles, then put them side by side here.</p>
          <Link href="/app" className="btn-primary mt-5">Summarize an article</Link>
        </Empty>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            {ids.map((id, i) => (
              <label key={i} className="min-w-0">
                <span className="label">{['First', 'Second', 'Third (optional)'][i]}</span>
                <select className="field text-sm" value={id} onChange={(e) => setIds((now) => now.map((v, j) => (j === i ? e.target.value : v)))}>
                  <option value="">None</option>
                  {items.map((r) => (
                    <option key={r.id} value={r.id} disabled={ids.includes(r.id) && r.id !== id}>{r.title}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          {terms ? (
            <>
              <section className="card rise mt-6">
                <h2 className="h3">Shared key words</h2>
                <div className="meter mt-3" role="img" aria-label={`${terms.overlap} percent of key words are shared`}>
                  <span style={{ width: `${terms.overlap}%` }} />
                </div>
                <p className="mt-2 text-sm text-muted">{terms.overlap}% of the key words appear in every one of them. Counted from the summaries and picked sentences.</p>
                <ul className="mt-3 flex flex-wrap gap-1.5">
                  {terms.shared.map((w) => <li key={w} dir="auto" className="tag !text-sm !text-ink">{w}</li>)}
                  {!terms.shared.length && <li className="text-sm text-muted">No key word appears in all of them.</li>}
                </ul>
              </section>
              <div className={`mt-6 grid gap-4 ${chosen.length === 3 ? 'xl:grid-cols-3' : 'md:grid-cols-2'}`}>
                {chosen.map((r, i) => {
                  const main = (r.sourceLanguage === 'ur' ? r.ur : r.en) ?? (r.en ?? r.ur)!;
                  return (
                    <article key={r.id} className="card rise" style={{ animationDelay: `${i * 80}ms` }}>
                      <h2 dir="auto" className="h3 break-words"><Link href={`/app/item/${r.id}`}>{r.title}</Link></h2>
                      <p className="mt-1 text-sm text-muted">{siteOf(r)} · {r.wordCount.toLocaleString()} words</p>
                      <p dir="auto" className={`mt-4 break-words ${main === r.ur ? 'urdu' : 'font-serif'}`}>{main.summary}</p>
                      <ul dir="auto" className={`points mt-4 ${main === r.ur ? 'urdu' : 'text-base'}`}>
                        {main.keyPoints.map((p, j) => <li key={j}>{p}</li>)}
                      </ul>
                      <h3 className="mt-4 border-t border-line pt-3 text-base">Only in this one</h3>
                      <p dir="auto" className="mt-1 text-sm text-muted">{terms.only[i].join(', ') || 'Nothing that the others lack.'}</p>
                    </article>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="mt-6"><Empty title="Choose two summaries"><p>Pick them above to see what they share.</p></Empty></div>
          )}
        </>
      )}
    </div>
  );
}
