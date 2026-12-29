'use client';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { metaOf, siteOf } from '@/lib/insights';
import type { SummaryRecord } from '@/lib/types';
import { useLibrary } from '../../../components/library';
import Result from '../../../components/Result';
import { day, Empty, Icon, Loading } from '../../../components/ui';

const SentenceMap = dynamic(() => import('../../../components/three/SentenceMap'), { ssr: false, loading: () => <div className="h-[560px]" /> });

function Organize({ item }: { item: SummaryRecord }) {
  const { setMeta, collections, createCollection, remove } = useLibrary();
  const router = useRouter();
  const meta = metaOf(item);
  const [tag, setTag] = useState('');
  const [note, setNote] = useState(meta.note);
  const [name, setName] = useState<string | null>(null);

  useEffect(() => setNote(meta.note), [meta.note]);
  const saveNote = () => note !== meta.note && setMeta(item.id, { note });

  function addTags(event: React.FormEvent) {
    event.preventDefault();
    const added = tag.split(',').map((t) => t.trim().toLowerCase().slice(0, 30)).filter(Boolean);
    if (added.length) setMeta(item.id, { tags: [...new Set([...meta.tags, ...added])].slice(0, 12) });
    setTag('');
  }

  function addCollection(event: React.FormEvent) {
    event.preventDefault();
    if (name?.trim()) setMeta(item.id, { collection: createCollection(name) });
    setName(null);
  }

  return (
    <aside className="card h-fit space-y-5 lg:sticky lg:top-6" aria-label="Organize">
      <div className="flex gap-2">
        <button className="btn flex-1" aria-pressed={meta.starred} onClick={() => setMeta(item.id, { starred: !meta.starred })}>
          <Icon name="star" size={15} filled={meta.starred} /> {meta.starred ? 'Starred' : 'Star'}
        </button>
        <button className="btn flex-1" aria-pressed={meta.read} onClick={() => setMeta(item.id, { read: !meta.read })}>
          {meta.read && <Icon name="check" size={15} />} {meta.read ? 'Read' : 'Mark read'}
        </button>
      </div>

      <div>
        <label className="label" htmlFor="collection">Collection</label>
        {name === null ? (
          <select id="collection" className="field text-sm" value={meta.collection ?? ''}
            onChange={(e) => (e.target.value === '+' ? setName('') : setMeta(item.id, { collection: e.target.value || null }))}>
            <option value="">None</option>
            {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="+">New collection…</option>
          </select>
        ) : (
          <form onSubmit={addCollection} className="flex gap-2">
            <input id="collection" autoFocus className="field text-sm" maxLength={60} placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn">Add</button>
          </form>
        )}
      </div>

      <div>
        <label className="label" htmlFor="tag">Tags</label>
        {meta.tags.length > 0 && (
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {meta.tags.map((t) => (
              <li key={t} className="tag !text-sm">
                <Link href={`/app/library?tag=${encodeURIComponent(t)}`}>{t}</Link>
                <button aria-label={`Remove tag ${t}`} onClick={() => setMeta(item.id, { tags: meta.tags.filter((x) => x !== t) })}>
                  <Icon name="close" size={12} />
                </button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={addTags} className="flex gap-2">
          <input id="tag" className="field text-sm" placeholder="research, to quote" value={tag} onChange={(e) => setTag(e.target.value)} />
          <button className="btn">Add</button>
        </form>
      </div>

      <div>
        <label className="label" htmlFor="note">Your note</label>
        <textarea id="note" dir="auto" className="field h-28 resize-y text-sm" maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} onBlur={saveNote} placeholder="What do you want to remember? Saved when you click away." />
      </div>

      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 border-t border-line pt-4 text-sm">
        <dt className="text-muted">Source</dt><dd className="break-words">{siteOf(item)}</dd>
        {item.author && (<><dt className="text-muted">Author</dt><dd>{item.author}</dd></>)}
        {item.published && (<><dt className="text-muted">Published</dt><dd>{day(item.published)}</dd></>)}
        <dt className="text-muted">Saved</dt><dd>{day(item.createdAt)}</dd>
      </dl>

      <button className="btn btn-danger w-full" onClick={() => { remove([item.id]); router.push('/app/library'); }}>
        <Icon name="trash" size={15} /> Delete summary
      </button>
    </aside>
  );
}

export default function Item() {
  const { id } = useParams<{ id: string }>();
  const { ready, items } = useLibrary();
  const item = items.find((r) => r.id === id);

  return (
    <div className="page">
      <p className="mb-4"><Link href="/app/library" className="link">Back to the library</Link></p>
      {item ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <div className="min-w-0 space-y-8">
            <h1 dir="auto" className="break-words text-3xl leading-tight tracking-tight sm:text-4xl">{item.title}</h1>
            <Result key={item.id} record={item} />
            {item.map && <SentenceMap key={`map${item.id}`} title={item.title} map={item.map} label={item.engine === 'gemini' ? 'Ranked by the built-in scorer, not by Gemini' : 'Where the summary came from'} />}
          </div>
          <Organize key={`meta${item.id}`} item={item} />
        </div>
      ) : !ready ? (
        <Loading />
      ) : (
        <Empty title="Summary not found">
          <p>It may have been deleted, or it belongs to another account or device.</p>
          <Link href="/app/library" className="btn mt-4">Go to the library</Link>
        </Empty>
      )}
    </div>
  );
}
