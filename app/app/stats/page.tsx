'use client';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { stats } from '@/lib/insights';
import { useLibrary } from '../../components/library';
import { CountUp, Empty, Loading, Reveal } from '../../components/ui';

const Shelf = dynamic(() => import('../../components/three/Shelf'), { ssr: false, loading: () => <div className="h-[380px]" /> });

function Ranked({ title, rows, empty, href }: { title: string; rows: [string, number][]; empty: string; href?: (name: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <section className="card">
      <h2 className="h3 mb-3">{title}</h2>
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map(([name, n]) => (
            <li key={name}>
              <div className="flex justify-between gap-3 text-sm">
                {href ? <Link className="link truncate" href={href(name)}>{name}</Link> : <span className="truncate">{name}</span>}
                <span className="tabular-nums text-muted">{n}</span>
              </div>
              <div className="hbar" style={{ width: `${(n / max) * 100}%` }} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">{empty}</p>
      )}
    </section>
  );
}

export default function Statistics() {
  const { ready, items, collections } = useLibrary();
  const s = stats(items);
  const most = Math.max(1, ...s.weeks.map((w) => w.count));

  return (
    <div className="page">
      <div className="page-head">
        <h1>Statistics</h1>
        {s.streak > 1 && <p className="text-muted">{s.streak} days in a row</p>}
      </div>
      {!ready ? (
        <Loading />
      ) : !items.length ? (
        <Empty title="No reading to count yet">
          <p>Once you have saved a summary, your words, time saved and bookshelf appear here.</p>
          <Link href="/app" className="btn-primary mt-5">Summarize an article</Link>
        </Empty>
      ) : (
        <div className="space-y-8">
          <div className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4">
            <div className="stat"><strong><CountUp value={s.count} /></strong><span>summaries saved</span></div>
            <div className="stat"><strong><CountUp value={s.wordsIn} /></strong><span>words in the articles</span></div>
            <div className="stat"><strong><CountUp value={s.minutes} /></strong><span>{s.minutes === 1 ? 'minute' : 'minutes'} of reading saved, at 200 words a minute</span></div>
            <div className="stat"><strong><CountUp value={s.read} /></strong><span>marked as read, {s.urdu} from Urdu sources</span></div>
          </div>

          <section>
            <h2 className="h3 mb-2">Your shelf</h2>
            <Shelf items={items} collections={collections} />
          </section>

          <Reveal>
            <section className="card">
              <h2 className="h3">Summaries per week</h2>
              <div className="mt-4 flex h-48 items-end gap-2" role="img" aria-label={s.weeks.map((w) => `${w.count} in the week of ${w.start.toDateString()}`).join(', ')}>
                {s.weeks.map((w, i) => (
                  <div key={i} className="bar-col">
                    <span className="text-xs tabular-nums text-muted">{w.count || ''}</span>
                    <i style={{ height: `${(w.count / most) * 75}%`, animationDelay: `${i * 60}ms` }} />
                    <span className="whitespace-nowrap text-[11px] text-muted">
                      {w.start.getDate()}<span className="max-sm:hidden"> {w.start.toLocaleDateString(undefined, { month: 'short' })}</span>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </Reveal>

          <div className="grid gap-4 md:grid-cols-2">
            <Ranked title="Where you read from" rows={s.sites} empty="No sources yet." />
            <Ranked title="Most used tags" rows={s.tags} empty="Tag a summary to see your subjects here." href={(t) => `/app/library?tag=${encodeURIComponent(t)}`} />
          </div>
        </div>
      )}
    </div>
  );
}
