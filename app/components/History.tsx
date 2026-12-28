'use client';
import type { SummaryRecord } from '@/lib/types';

interface Props {
  items: SummaryRecord[];
  query: string;
  activeId?: string;
  onQuery: (q: string) => void;
  onOpen: (record: SummaryRecord) => void;
  onDelete: (id: string) => void;
  onClear: () => void;
}

export default function History({ items, query, activeId, onQuery, onOpen, onDelete, onClear }: Props) {
  return (
    <aside className="card h-fit p-5 lg:sticky lg:top-6" aria-label="History">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold">History</h2>
        {items.length > 0 && !query && (
          <button className="text-sm text-stone-500 underline hover:text-red-600" onClick={onClear}>
            Clear all
          </button>
        )}
      </div>
      <input
        type="search"
        className="field mt-3 !py-2 text-sm"
        placeholder="Search history"
        aria-label="Search history"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
      />
      {items.length === 0 ? (
        <p className="mt-4 text-sm text-stone-500">{query ? 'Nothing matches your search.' : 'Your summaries will appear here.'}</p>
      ) : (
        <ul className="mt-3 max-h-[60vh] space-y-2 overflow-y-auto">
          {items.map((item) => (
            <li key={item.id} className={`flex items-start gap-1 rounded-xl border p-1 ${item.id === activeId ? 'border-emerald-600' : 'border-transparent hover:border-stone-300 dark:hover:border-stone-700'}`}>
              <button className="min-w-0 flex-1 rounded-lg p-2 text-left" onClick={() => onOpen(item)}>
                <span dir="auto" className="line-clamp-2 text-sm font-medium">{item.title}</span>
                <span className="mt-1 block text-xs text-stone-500">
                  {new Date(item.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ·{' '}
                  {item.sourceLanguage === 'ur' ? 'Urdu' : 'English'} · {item.wordCount} words
                </span>
              </button>
              <button className="rounded-lg px-2 py-1 text-stone-400 hover:text-red-600" aria-label={`Delete ${item.title}`} onClick={() => onDelete(item.id)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
