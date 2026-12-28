'use client';
import Link from 'next/link';
import { useState } from 'react';
import { download, markdown } from '@/lib/export';
import { binding } from '../../components/three/Shelf';
import { useLibrary } from '../../components/library';
import { Empty, Icon, Loading, Reveal } from '../../components/ui';

export default function Collections() {
  const { ready, items, collections, createCollection, renameCollection, deleteCollection } = useLibrary();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);

  function add(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    createCollection(name);
    setName('');
  }

  return (
    <div className="page">
      <div className="page-head">
        <h1>Collections</h1>
        <form onSubmit={add} className="flex w-full gap-2 sm:w-auto">
          <input className="field text-sm sm:!w-64" maxLength={60} placeholder="New collection name" aria-label="New collection name" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn-primary !min-h-10 !px-4 text-sm" disabled={!name.trim()}>Create</button>
        </form>
      </div>

      {!ready ? (
        <Loading />
      ) : !collections.length ? (
        <Empty title="No collections yet">
          <p>A collection keeps the reading for one project or subject together. Name one above, then add summaries to it from the library.</p>
        </Empty>
      ) : (
        <ul className="border-t border-ink">
          {collections.map((c, i) => {
            const own = items.filter((r) => r.meta?.collection === c.id);
            return (
              <li key={c.id} className="border-b border-line py-5">
                <Reveal delay={i * 40}>
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="h-9 w-3 shrink-0" style={{ background: binding(collections, c.id) }} aria-hidden />
                    {editing?.id === c.id ? (
                      <form className="flex min-w-0 flex-1 gap-2" onSubmit={(e) => { e.preventDefault(); if (editing.name.trim()) renameCollection(c.id, editing.name); setEditing(null); }}>
                        <input autoFocus className="field text-sm" maxLength={60} aria-label="Collection name" value={editing.name} onChange={(e) => setEditing({ id: c.id, name: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && setEditing(null)} />
                        <button className="btn">Save</button>
                      </form>
                    ) : (
                      <h2 className="h3 min-w-0 flex-1 break-words !text-2xl">{c.name}</h2>
                    )}
                    <span className="text-sm text-muted">{own.length} {own.length === 1 ? 'summary' : 'summaries'}</span>
                    <div className="flex gap-2">
                      <Link className="btn" href={`/app/library?collection=${c.id}`}>Open</Link>
                      <button className="btn" disabled={!own.length} onClick={() => download(`# ${c.name}\n\n${own.map(markdown).join('\n\n===\n\n')}`, 'collection.md')}>Export</button>
                      <button className="btn" onClick={() => setEditing({ id: c.id, name: c.name })}>Rename</button>
                      <button className="icon-btn" aria-label={`Delete collection ${c.name}`} onClick={() => window.confirm(`Delete the collection "${c.name}"? Its summaries stay in your library.`) && deleteCollection(c.id)}>
                        <Icon name="trash" />
                      </button>
                    </div>
                  </div>
                  {own.length > 0 && (
                    <ul className="mt-2 ps-6">
                      {own.slice(0, 3).map((r) => (
                        <li key={r.id}><Link href={`/app/item/${r.id}`} dir="auto" className="link line-clamp-1 break-words">{r.title}</Link></li>
                      ))}
                    </ul>
                  )}
                </Reveal>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
