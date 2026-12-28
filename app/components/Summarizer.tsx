'use client';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mergeHistory, readLocal, recordKey, searchHistory, writeLocal } from '@/lib/browser-history';
import { localSummary } from '@/lib/local-summary';
import type { Length, SummaryRecord } from '@/lib/types';
import History from './History';
import Result, { markdown, saveMarkdown } from './Result';
import { SAMPLE_EN, SAMPLE_UR } from './sample';

const SentenceMap = dynamic(() => import('./SentenceMap'), { ssr: false, loading: () => <div className="h-[380px]" /> });

const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => {} };
  }
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new Error('Could not reach the server. Check your connection.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? `Request failed (${response.status}).`);
  return data as T;
}

export default function Summarizer() {
  const [mode, setMode] = useState<'url' | 'text'>('url');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [length, setLength] = useState<Length>('medium');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [record, setRecord] = useState<SummaryRecord | null>(null);
  const [history, setHistory] = useState<SummaryRecord[]>([]);
  const [query, setQuery] = useState('');
  const resultRef = useRef<HTMLDivElement>(null);

  // What the page shows before anything is summarized: the sample article, scored right here.
  const sample = useMemo(() => localSummary(SAMPLE_EN.slice(SAMPLE_EN.indexOf('\n') + 1), SAMPLE_EN.split('\n')[0], 'medium').map, []);

  const keep = useCallback((items: SummaryRecord[]) => {
    setHistory(items);
    writeLocal(storage(), items);
  }, []);

  useEffect(() => {
    const local = readLocal(storage());
    setHistory(local);
    api<{ items: SummaryRecord[] }>('/api/history')
      .then(({ items }) => keep(mergeHistory(readLocal(storage()), items)))
      .catch(() => {
        // The browser copy is already on screen.
      });
  }, [keep]);

  function show(next: SummaryRecord) {
    setRecord(next);
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  async function submit(event?: React.FormEvent) {
    event?.preventDefault();
    if (busy) return;
    let address = url.trim();
    if (mode === 'url' && address && !/^[a-z][a-z0-9+.-]*:/i.test(address)) address = `https://${address}`;
    const value = mode === 'url' ? address : text.trim();
    if (!value) return setError(mode === 'url' ? 'Enter a web address first.' : 'Paste some text first.');
    setBusy(true);
    setError('');
    try {
      const data = await api<{ record: SummaryRecord; saved: boolean }>('/api/summarize', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ [mode]: value, length }),
      });
      show(data.record);
      setQuery('');
      keep(mergeHistory([data.record], readLocal(storage())));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function forget(target: SummaryRecord) {
    keep(history.filter((r) => recordKey(r) !== recordKey(target)));
    if (record?.id === target.id) setRecord(null);
    api(`/api/history?id=${encodeURIComponent(target.id)}`, { method: 'DELETE' }).catch((e) => setError((e as Error).message));
  }

  function clearAll() {
    if (!window.confirm('Delete all of your history?')) return;
    keep([]);
    setRecord(null);
    api('/api/history?all=1', { method: 'DELETE' }).catch((e) => setError((e as Error).message));
  }

  const fill = (value: string) => {
    setMode('text');
    setText(value);
    setError('');
  };

  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <div className="mx-auto max-w-[1200px] px-5 py-5 sm:px-8">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-ink pb-4">
        <h1 className="text-2xl font-semibold sm:text-3xl">
          Blog Summarizer <span lang="ur" dir="rtl" className="urdu ms-2 text-xl text-accent">خلاصہ</span>
        </h1>
        <p className="text-muted">Long article in, short read out, in English and Urdu.</p>
      </header>

      <main className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="min-w-0 space-y-10">
          <div className="grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
            <form onSubmit={submit} noValidate onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && submit()}>
              <div role="tablist" aria-label="Input type" className="mb-4 flex gap-5 border-b border-rule">
                {(['url', 'text'] as const).map((m) => (
                  <button key={m} type="button" role="tab" aria-selected={mode === m} className="tab" onClick={() => { setMode(m); setError(''); }}>
                    {m === 'url' ? 'From a link' : 'Paste text'}
                  </button>
                ))}
              </div>
              {mode === 'url' ? (
                <input className="field" type="url" inputMode="url" maxLength={2048} aria-label="Article address" placeholder="https://example.com/blog/article" value={url} onChange={(e) => setUrl(e.target.value)} />
              ) : (
                <>
                  <textarea className="field h-48 resize-y font-serif" dir="auto" maxLength={100_000} aria-label="Article text" placeholder="Paste an article in English or Urdu. The first line can be its title." value={text} onChange={(e) => setText(e.target.value)} />
                  <p className="mt-1 text-sm text-muted">{words.toLocaleString()} words{words > 0 && words < 40 ? ', at least 40 are needed' : ''}. Ctrl+Enter summarizes.</p>
                </>
              )}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-base">
                  Length
                  <select className="field !w-auto !py-2 text-base" value={length} onChange={(e) => setLength(e.target.value as Length)}>
                    <option value="short">Short</option>
                    <option value="medium">Medium</option>
                    <option value="long">Long</option>
                  </select>
                </label>
                <button className="btn-primary w-full sm:w-auto" disabled={busy}>
                  {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-onaccent/40 border-t-onaccent" aria-hidden />}
                  {busy ? 'Summarizing…' : 'Summarize'}
                </button>
              </div>
              {error && <p role="alert" className="mt-4 border-s-4 border-red-700 bg-raised px-4 py-3 text-base">{error}</p>}
              <p className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
                No article at hand?
                <button type="button" className="link" onClick={() => fill(SAMPLE_EN)}>English sample</button>
                <button type="button" className="link" onClick={() => fill(SAMPLE_UR)}>Urdu sample</button>
              </p>
            </form>

            <SentenceMap
              key={record?.id ?? 'sample'}
              map={record?.map ?? sample}
              label={!record?.map ? 'Showing the sample article' : record.engine === 'gemini' ? 'Ranked by the built-in scorer, not by Gemini' : 'Your article'}
            />
          </div>

          <div ref={resultRef} className="scroll-mt-4">
            {record && <Result key={record.id} record={record} />}
          </div>
        </div>
        <History
          items={searchHistory(history, query)}
          query={query}
          activeId={record?.id}
          onQuery={setQuery}
          onOpen={show}
          onDelete={forget}
          onClear={clearAll}
          onExport={() => saveMarkdown(history.map(markdown).join('\n\n===\n\n'), 'summaries.md')}
        />
      </main>
    </div>
  );
}
