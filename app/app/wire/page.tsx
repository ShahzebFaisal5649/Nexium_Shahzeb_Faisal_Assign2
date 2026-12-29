'use client';
/** The Wire: the newest articles from the blogs you follow, one button from a summary. */
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { readFeeds, writeFeeds, type Followed } from '@/lib/browser-history';
import type { Feed } from '@/lib/feed';
import { api, storage, useLibrary } from '../../components/library';
import { day, Empty, Loading } from '../../components/ui';

export default function Wire() {
  const { ready, user, items, summarize, fail, toast } = useLibrary();
  const router = useRouter();
  const [follows, setFollows] = useState<Followed[] | null>(null);
  const [address, setAddress] = useState('');
  const [open, setOpen] = useState('');
  const [feed, setFeed] = useState<Feed | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [working, setWorking] = useState('');

  const read = useCallback(async (url: string) => {
    setOpen(url);
    setFeed(null);
    setError('');
    setBusy(true);
    try {
      const { feed } = await api<{ feed: Feed }>(`/api/wire?url=${encodeURIComponent(url)}`);
      setOpen(feed.url);
      setFeed(feed);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    const start = (list: Followed[]) => {
      setFollows(list);
      if (list[0]) read(list[0].url);
    };
    if (user) api<{ items: Followed[] }>('/api/wire').then((d) => start(d.items), (e) => (fail(e), start([])));
    else start(readFeeds(storage()));
  }, [ready, user?.email, fail, read]);

  async function follow(next: Feed) {
    const entry = { url: next.url, title: next.title };
    try {
      if (user) await api('/api/wire', 'POST', entry);
      const list = [...(follows ?? []).filter((f) => f.url !== entry.url), entry];
      if (!user) writeFeeds(storage(), list);
      setFollows(list);
      toast(`Following ${entry.title}.`);
    } catch (e) {
      fail(e);
    }
  }

  async function unfollow(url: string) {
    try {
      if (user) await api(`/api/wire?url=${encodeURIComponent(url)}`, 'DELETE');
      const list = (follows ?? []).filter((f) => f.url !== url);
      if (!user) writeFeeds(storage(), list);
      setFollows(list);
      toast('No longer following.');
    } catch (e) {
      fail(e);
    }
  }

  function look(event: React.FormEvent) {
    event.preventDefault();
    let url = address.trim();
    if (!url) return setError('Enter the address of a blog or its feed.');
    if (!/^https?:/i.test(url)) url = `https://${url}`;
    read(url);
  }

  async function cut(url: string) {
    setWorking(url);
    try {
      const record = await summarize({ url, length: 'medium' });
      router.push(`/app/item/${record.id}`);
    } catch (e) {
      fail(e);
      setWorking('');
    }
  }

  const followed = !!feed && !!follows?.some((f) => f.url === feed.url);

  return (
    <div className="page">
      <div className="page-head">
        <h1>The Wire</h1>
        <form onSubmit={look} className="flex w-full gap-2 sm:w-auto" noValidate>
          <input className="field text-sm sm:!w-80" type="url" inputMode="url" maxLength={2048} aria-label="Blog or feed address" placeholder="Blog or feed address" value={address} onChange={(e) => setAddress(e.target.value)} />
          <button className="btn-primary !min-h-10 !px-4" disabled={busy}>Look up</button>
        </form>
      </div>

      {follows === null ? (
        <Loading />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <aside className="min-w-0 lg:border-e lg:border-line lg:pe-5">
            <p className="kicker mb-2">Following</p>
            {follows.length === 0 ? (
              <p className="text-base text-muted">Nothing yet. Look up a blog, then follow it.</p>
            ) : (
              <ul>
                {follows.map((f) => (
                  <li key={f.url} className="flex items-center gap-1 border-t border-line">
                    <button className={`min-w-0 flex-1 truncate py-2.5 text-start text-sm font-bold ${f.url === open ? 'text-accent' : ''}`} aria-current={f.url === open} onClick={() => read(f.url)}>{f.title}</button>
                    <button className="link shrink-0 !text-xs" onClick={() => unfollow(f.url)} aria-label={`Unfollow ${f.title}`}>Unfollow</button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <section className="min-w-0" aria-live="polite">
            {busy ? (
              <Loading />
            ) : error ? (
              <p role="alert" className="alert">{error}</p>
            ) : !feed ? (
              <Empty title="Your own news wire">
                <p>Type the address of a blog. If it publishes an RSS or Atom feed, its newest articles appear here, ready to summarize.</p>
              </Empty>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b-[3px] border-ink pb-2">
                  <h2 dir="auto" className="h2 min-w-0 break-words">{feed.title}</h2>
                  {!followed && <button className="btn" onClick={() => follow(feed)}>Follow this blog</button>}
                </div>
                {feed.entries.length === 0 && <p className="text-muted">The feed has no articles at the moment.</p>}
                <ol className="grid gap-x-6 md:grid-cols-2">
                  {feed.entries.map((entry) => {
                    const saved = items.find((r) => r.url === entry.url);
                    return (
                      <li key={entry.url} className="rise flex min-w-0 flex-col border-b border-line py-4">
                        {entry.published && <p className="font-sans text-xs text-muted">{day(entry.published)}</p>}
                        <h3 dir="auto" className="h3 break-words">
                          <a href={entry.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent">{entry.title}</a>
                        </h3>
                        {entry.teaser && <p dir="auto" className="mt-1 break-words text-base text-muted">{entry.teaser}</p>}
                        <div className="mt-auto pt-3">
                          {saved ? (
                            <button className="btn" onClick={() => router.push(`/app/item/${saved.id}`)}>Read your summary</button>
                          ) : (
                            <button className="btn" disabled={!!working} onClick={() => cut(entry.url)}>{working === entry.url ? 'Summarizing' : 'Summarize'}</button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
