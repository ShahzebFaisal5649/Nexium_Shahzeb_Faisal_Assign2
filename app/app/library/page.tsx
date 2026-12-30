'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { searchHistory } from '@/lib/browser-history';
import { EXAMPLE_EN, EXAMPLE_UR } from '@/lib/examples';
import { backup, csv, download, markdown } from '@/lib/export';
import { metaOf, tagCounts } from '@/lib/insights';
import { useLibrary } from '../../components/library';
import { Empty, ItemRow, Loading } from '../../components/ui';

export default function Library() {
  const { ready, user, items, collections, remove, setMeta, summarize, fail, toast } = useLibrary();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [collection, setCollection] = useState('');
  const [tag, setTag] = useState('');
  const [show, setShow] = useState('all');
  const [sort, setSort] = useState('new');
  const [selected, setSelected] = useState<string[]>([]);
  const [filling, setFilling] = useState(false);
  const search = useRef<HTMLInputElement>(null);

  // Filters can be set by a link, such as /app/library?collection=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setCollection(params.get('collection') ?? '');
    setTag(params.get('tag') ?? '');
  }, []);

  useEffect(() => {
    const slash = (e: KeyboardEvent) => {
      if (e.key === '/' && !(e.target as HTMLElement).closest('input, textarea, select')) {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener('keydown', slash);
    return () => window.removeEventListener('keydown', slash);
  }, []);

  const shown = searchHistory(items, query)
    .filter((r) => {
      const meta = metaOf(r);
      return (
        (!collection || meta.collection === collection) &&
        (!tag || meta.tags.includes(tag)) &&
        (show === 'all' || (show === 'unread' && !meta.read) || (show === 'starred' && meta.starred) || (show === 'urdu' && r.sourceLanguage === 'ur'))
      );
    })
    .sort((a, b) =>
      sort === 'long' ? b.wordCount - a.wordCount
      : sort === 'title' ? a.title.localeCompare(b.title)
      : sort === 'old' ? a.createdAt.localeCompare(b.createdAt)
      : b.createdAt.localeCompare(a.createdAt),
    );
  const chosen = items.filter((r) => selected.includes(r.id));
  const exporting = chosen.length ? chosen : shown;
  const filtered = !!(query || collection || tag || show !== 'all');

  async function addExamples() {
    setFilling(true);
    try {
      await summarize({ text: EXAMPLE_UR, length: 'short' });
      await summarize({ text: EXAMPLE_EN, length: 'medium' });
    } catch (e) {
      fail(e);
    } finally {
      setFilling(false);
    }
  }

  function exportAs(format: string) {
    if (format === 'md') download(exporting.map(markdown).join('\n\n===\n\n'), 'summaries.md');
    if (format === 'csv') download(csv(exporting, collections), 'summaries.csv', 'text/csv');
    if (format === 'json') download(backup(exporting, collections), 'summaries.json', 'application/json');
  }

  return (
    <div className="page">
      {user && user.hasRecoveryCode === false && (
        <p className="note mb-4">
          You have no recovery code, so a forgotten password could not be reset. <Link className="link" href="/app/settings">Create one in Settings</Link>.
        </p>
      )}
      <div className="page-head">
        <h1>Library</h1>
        {items.length > 0 && (
          <select className="field !w-auto !py-2 text-sm font-semibold" aria-label="Export" value="" onChange={(e) => exportAs(e.target.value)} disabled={!exporting.length}>
            <option value="" disabled>Export {exporting.length} {chosen.length ? 'selected' : 'shown'}</option>
            <option value="md">Markdown</option>
            <option value="csv">Spreadsheet (CSV)</option>
            <option value="json">Backup file (JSON)</option>
          </select>
        )}
      </div>

      {!ready ? (
        <Loading />
      ) : !items.length ? (
        <Empty title="Nothing saved yet">
          <p>Every article you summarize is kept here, ready to search, tag and compare.</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button className="btn-primary" onClick={() => router.push('/app')}>Summarize an article</button>
            <button className="btn" onClick={addExamples} disabled={filling}>{filling ? 'Adding' : 'Add two example articles'}</button>
          </div>
        </Empty>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
            <input ref={search} type="search" className="field text-sm" placeholder="Search titles, summaries, tags and notes" aria-label="Search library" value={query} onChange={(e) => setQuery(e.target.value)} />
            <select className="field text-sm" aria-label="Collection" value={collection} onChange={(e) => setCollection(e.target.value)}>
              <option value="">All collections</option>
              {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select className="field text-sm" aria-label="Tag" value={tag} onChange={(e) => setTag(e.target.value)}>
              <option value="">All tags</option>
              {tagCounts(items).map(([t, n]) => <option key={t} value={t}>{t} ({n})</option>)}
            </select>
            <select className="field text-sm" aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="new">Newest first</option>
              <option value="old">Oldest first</option>
              <option value="long">Longest article</option>
              <option value="title">Title</option>
            </select>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="segment" role="group" aria-label="Show">
              {[['all', 'All'], ['unread', 'Unread'], ['starred', 'Starred'], ['urdu', 'Urdu']].map(([id, label]) => (
                <button key={id} aria-pressed={show === id} onClick={() => setShow(id)}>{label}</button>
              ))}
            </div>
            <span className="text-sm text-muted" aria-live="polite">{shown.length} of {items.length}</span>
          </div>

          {chosen.length > 0 && (
            <div className="card rise mt-3 flex flex-wrap items-center gap-2 !p-3">
              <strong className="me-2 text-sm">{chosen.length} selected</strong>
              <button className="btn" disabled={chosen.length < 2 || chosen.length > 3} title="Choose two or three" onClick={() => router.push(`/app/compare?ids=${selected.join(',')}`)}>
                Compare
              </button>
              <button className="btn" onClick={() => { chosen.forEach((r) => setMeta(r.id, { read: true })); toast('Marked as read.'); setSelected([]); }}>
                Mark as read
              </button>
              {collections.length > 0 && (
                <select
                  className="field !w-auto !py-2 text-sm"
                  aria-label="Move to collection"
                  value=""
                  onChange={(e) => {
                    chosen.forEach((r) => setMeta(r.id, { collection: e.target.value }));
                    toast('Added to the collection.');
                    setSelected([]);
                  }}
                >
                  <option value="" disabled>Add to collection</option>
                  {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}
              <button className="btn btn-danger" onClick={() => { remove(selected); setSelected([]); }}>Delete</button>
              <button className="link ms-auto" onClick={() => setSelected([])}>Clear selection</button>
            </div>
          )}

          {shown.length ? (
            <ul className="mt-3 border-t border-ink">
              {shown.map((item) => (
                <ItemRow
                  key={item.id}
                  item={item}
                  select={
                    <input type="checkbox" className="check" aria-label={`Select ${item.title}`} checked={selected.includes(item.id)}
                      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, item.id] : s.filter((id) => id !== item.id)))} />
                  }
                />
              ))}
            </ul>
          ) : (
            <div className="mt-3">
              <Empty title="Nothing matches">
                <p>No saved summary fits that search and those filters.</p>
                {filtered && (
                  <button className="btn mt-4" onClick={() => { setQuery(''); setCollection(''); setTag(''); setShow('all'); }}>Show everything</button>
                )}
              </Empty>
            </div>
          )}
        </>
      )}
    </div>
  );
}
