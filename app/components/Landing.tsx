'use client';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { EXAMPLE_EN, EXAMPLE_UR } from '@/lib/examples';
import { localSummary } from '@/lib/local-summary';
import type { SummaryRecord } from '@/lib/types';
import Composer from './Composer';
import { useLibrary } from './library';
import Result from './Result';
import { Logo, Reveal, Today } from './ui';

const SentenceMap = dynamic(() => import('./three/SentenceMap'), { ssr: false, loading: () => <div className="h-[560px]" /> });
const Story = dynamic(() => import('./three/Story'), { ssr: false, loading: () => <div className="story" /> });

const split = (value: string) => {
  const [title, ...body] = value.split('\n');
  return { title, summary: localSummary(body.join('\n'), title, 'short') };
};

export default function Landing() {
  const { user, items } = useLibrary();
  const [record, setRecord] = useState<SummaryRecord | null>(null);
  const result = useRef<HTMLDivElement>(null);
  const en = useMemo(() => split(EXAMPLE_EN), []);
  const ur = useMemo(() => split(EXAMPLE_UR), []);
  const exampleMap = useMemo(() => {
    const [title, ...body] = EXAMPLE_EN.split('\n');
    return localSummary(body.join('\n'), title, 'medium').map;
  }, []);

  const show = (next: SummaryRecord) => {
    setRecord(next);
    requestAnimationFrame(() => result.current?.scrollIntoView({ block: 'start' }));
  };

  return (
    <>
      <header className="mast">
        <div className="mast-strip">
          <span className="min-w-0 max-sm:hidden"><Today /></span>
          <span className="max-md:hidden">English and اردو</span>
          <nav className="flex gap-4 whitespace-nowrap max-sm:w-full max-sm:justify-between" aria-label="Account">
            <Link href="/app/library">Library{items.length ? ` (${items.length})` : ''}</Link>
            {!user && <Link href="/signin">Sign in</Link>}
            <Link href="/app" className="text-accent">Open the app</Link>
          </nav>
        </div>
        <div className="wrap flex justify-center"><Logo /></div>
        <div className="section-bar !static">
          <nav aria-label="Sections">
            {[['/app', 'Summarize'], ['/app/wire', 'The Wire'], ['/app/library', 'Library'], ['/app/collections', 'Collections'], ['/app/edition', 'Front page'], ['/app/compare', 'Compare'], ['/app/stats', 'Statistics'], ['/app/settings', 'Settings']].map(([href, label]) => (
              <Link key={href} href={href} className="nav-link">{label}</Link>
            ))}
          </nav>
        </div>
      </header>

      <main>
        <section className="wrap grid gap-8 py-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-10 lg:py-10">
          <div className="min-w-0 rise lg:border-e lg:border-line lg:pe-10">
            <p className="kicker mb-3">Long reads, cut down to size</p>
            <h1 className="h1">
              Read the sentences that <span className="swipe">carry it.</span>
            </h1>
            <p className="mt-4 max-w-[46ch] text-lg text-muted">
              Give it a link or a long article. Get a short summary in English or Urdu, see where it came from, listen to
              it and keep it where you can find it again.
            </p>
            <div className="card card-rule mt-6">
              <Composer onDone={show} />
            </div>
          </div>
          <div className="min-w-0">
            <SentenceMap
              key={record?.id ?? 'example'}
              title={record?.title ?? 'How a rooftop garden cooled one small office'}
              map={record?.map ?? exampleMap}
              label={!record?.map ? 'An article about a rooftop garden' : record.engine === 'gemini' ? 'Ranked by the built-in scorer, not by Gemini' : 'Your article'}
            />
          </div>
        </section>

        <div ref={result} className="wrap scroll-mt-4">
          {record && (
            <div className="pb-12">
              <Result key={record.id} record={record} />
              <p className="mt-3">
                <Link href={`/app/item/${record.id}`} className="link">Add tags and notes in your library</Link>
              </p>
            </div>
          )}
        </div>

        <div className="border-y border-line bg-surface">
          <Story />
        </div>

        <section className="wrap py-16 sm:py-24">
          <Reveal>
            <h2 className="h2 max-w-[20ch]">Everything after the summary.</h2>
          </Reveal>
          <div className="mt-10">
            {[
              ['The Wire', 'Follow blogs by their RSS or Atom feed, see what is new in one place and summarize an article with one button.', '/app/wire', 'Follow a blog'],
              ['Front page', 'Lay your unread or starred summaries out as a one-page newspaper, then print it or save it as a PDF.', '/app/edition', 'Make a front page'],
              ['Library', 'Every summary is kept with its source. Search titles, summaries, tags and your own notes, star the good ones and mark what you have read. With an account you can share a read-only link.', '/app/library', 'Open the library'],
              ['Collections and tags', 'Group reading by project or subject, then export a collection as Markdown, a spreadsheet file or a full backup.', '/app/collections', 'Make a collection'],
              ['Compare', 'Put two or three summaries side by side and see which key words they share and which each one uses alone.', '/app/compare', 'Compare articles'],
              ['Reading statistics', 'Words read, time saved, the weeks you read most, and your library as a shelf of books you can pick up.', '/app/stats', 'See your shelf'],
            ].map(([title, body, href, action], i) => (
              <Reveal key={title} delay={i * 60} className="grid gap-2 border-t border-line py-7 md:grid-cols-[16rem_minmax(0,1fr)_12rem] md:items-baseline md:gap-8">
                <h3 className="h3 !text-2xl">{title}</h3>
                <p className="max-w-[58ch] text-muted">{body}</p>
                <Link href={href} className="link md:text-end">{action}</Link>
              </Reveal>
            ))}
          </div>
        </section>

        <section className="border-t border-line bg-surface">
          <div className="wrap grid gap-10 py-16 md:grid-cols-2">
            <Reveal className="min-w-0">
              <h2 className="h2">English and Urdu, set properly.</h2>
              <p className="mt-4 max-w-[48ch] text-muted">
                Urdu reads right to left in Nastaliq, with room to breathe. Where Gemini is enabled, each article is written
                up in both languages. Otherwise you get its key sentences in the language it was written in.
              </p>
              <blockquote className="mt-6 border-s-4 border-accent ps-4 text-lg italic">{en.summary.summary}</blockquote>
            </Reveal>
            <Reveal delay={120} className="min-w-0">
              <div lang="ur" dir="rtl" className="urdu card">
                <h3 className="text-2xl !leading-[2]">{ur.title}</h3>
                <p className="mt-2 text-lg">{ur.summary.summary}</p>
              </div>
            </Reveal>
          </div>
        </section>

        <section className="wrap py-20 text-center">
          <Reveal>
            <h2 className="h2">Start with the article you have been putting off.</h2>
            <p className="mx-auto mt-3 max-w-[52ch] text-muted">
              It works without an account. Make one when you want the same library on another device.
            </p>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <Link href="/app" className="btn-primary">Summarize an article</Link>
              {!user && <Link href="/signup" className="btn">Create an account</Link>}
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="wrap flex flex-wrap justify-between gap-3 py-6 text-sm text-muted">
          <span>Blog Summarizer</span>
          <span>Pages that build their text with JavaScript may need to be pasted as text.</span>
        </div>
      </footer>
    </>
  );
}
