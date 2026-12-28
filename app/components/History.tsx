'use client';
import type { SummaryRecord } from '@/lib/types';

interface Props {
  items: SummaryRecord[];
  query: string;
  activeId?: string;
  onQuery: (q: string) => void;
  onOpen: (record: SummaryRecord) => void;
  onDelete: (record: SummaryRecord) => void;
  onClear: () => void;
  onExport: () => void;
}

export default function History({ items, query, activeId, onQuery, onOpen, onDelete, onClear, onExport }: Props) {
  return (
    <aside className="h-fit border-t-2 border-ink pt-3 lg:sticky lg:top-6" aria-label="History">
      <h2 className="text-xl font-semibold">History</h2>
      <input type="search" className="field mt-3 text-sm" placeholder="Search history" aria-label="Search history" value={query} onChange={(e) => onQuery(e.target.value)} />
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-muted">{query ? 'Nothing matches your search.' : 'Your summaries will appear here.'}</p>
      ) : (
        <ul className="mt-2 max-h-[60vh] overflow-y-auto">
          {items.map((item) => (
            <li key={item.id} className={`flex items-start gap-2 border-b border-rule border-s-[3px] ps-2 ${item.id === activeId ? 'border-s-accent' : 'border-s-transparent'}`}>
              <button className="min-w-0 flex-1 py-3 text-left" onClick={() => onOpen(item)}>
                <span dir="auto" className="line-clamp-2 font-serif font-semibold leading-snug">{item.title}</span>
                <span className="mt-1 block text-sm text-muted">
                  {new Date(item.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ·{' '}
                  {item.sourceLanguage === 'ur' ? 'Urdu' : 'English'} · {item.wordCount} words
                </span>
              </button>
              <button className="px-2 py-3 text-lg text-muted hover:text-ink" aria-label={`Delete ${item.title}`} onClick={() => onDelete(item)}>×</button>
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && !query && (
        <div className="mt-3 flex justify-between">
          <button className="link" onClick={onExport}>Export all</button>
          <button className="link" onClick={onClear}>Clear all</button>
        </div>
      )}
    </aside>
  );
}
