import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findShare } from '@/lib/share';
import { Logo } from '../../components/ui';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Shared summary', robots: { index: false, follow: false } };

export default async function Shared({ params }: { params: Promise<{ token: string }> }) {
  const record = await findShare((await params).token);
  if (!record) notFound();
  const versions = (['en', 'ur'] as const).filter((l) => record[l]).sort((a, b) => Number(b === record.sourceLanguage) - Number(a === record.sourceLanguage));

  return (
    <>
      <header className="mast border-b-[3px] border-ink"><div className="wrap flex justify-center"><Logo /></div></header>
      <main className="wrap max-w-[780px] py-8">
        <p className="kicker">Shared summary</p>
        {versions.map((lang) => {
          const s = record[lang]!;
          const urdu = lang === 'ur';
          return (
            <article key={lang} lang={lang} dir={urdu ? 'rtl' : 'ltr'} className={`rise mt-4 border-b border-ink pb-8 ${urdu ? 'urdu' : ''}`}>
              <h1 className={`h2 break-words ${urdu ? '!leading-[2]' : ''}`}>{s.title}</h1>
              <p className={`mt-4 break-words text-xl ${urdu ? '' : 'dropcap'}`}>{s.summary}</p>
              <ul className="points mt-5">{s.keyPoints.map((p, i) => <li key={i}>{p}</li>)}</ul>
            </article>
          );
        })}
        <p className="mt-5 font-sans text-sm text-muted">
          {record.engine === 'gemini' ? 'Written by Gemini.' : 'Key sentences taken from the article.'} The article had {record.wordCount.toLocaleString()} words.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          {record.url && /^https?:/i.test(record.url) && <a className="btn !min-h-11" href={record.url} target="_blank" rel="noopener noreferrer nofollow">Read the original</a>}
          <Link href="/app" className="btn-primary">Summarize your own</Link>
        </div>
      </main>
    </>
  );
}
