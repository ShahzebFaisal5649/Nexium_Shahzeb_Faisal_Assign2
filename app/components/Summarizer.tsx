'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Length, SummaryRecord } from '@/lib/types';
import History from './History';
import Result from './Result';
import { SAMPLE_EN, SAMPLE_UR } from './sample';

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
  const latest = useRef(0);
  const resultRef = useRef<HTMLDivElement>(null);

  // Only the newest response may update the list, so fast typing cannot show stale results.
  const refresh = useCallback(async (q: string) => {
    const ticket = ++latest.current;
    try {
      const { items } = await api<{ items: SummaryRecord[] }>(`/api/history?q=${encodeURIComponent(q)}`);
      if (ticket === latest.current) setHistory(items);
    } catch (e) {
      if (ticket === latest.current) setError(`History is unavailable. ${(e as Error).message}`);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => refresh(query), query ? 250 : 0);
    return () => clearTimeout(timer);
  }, [query, refresh]);

  function show(next: SummaryRecord) {
    setRecord(next);
    requestAnimationFrame(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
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
      if (!data.saved) setError('The summary is ready but could not be saved to history.');
      setQuery('');
      await refresh('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(path: string, gone: (r: SummaryRecord) => boolean) {
    try {
      await api(path, { method: 'DELETE' });
      if (record && gone(record)) setRecord(null);
      await refresh(query);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const useSample = (sample: string) => {
    setMode('text');
    setText(sample);
    setError('');
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <header className="mb-6">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
          Blog Summarizer <span lang="ur" dir="rtl" className="urdu ms-2 text-2xl text-emerald-700 dark:text-emerald-400">خلاصہ</span>
        </h1>
        <p className="mt-1 text-stone-600 dark:text-stone-400">
          Turn a long article into a short read, in English and Urdu, and listen to it.
        </p>
      </header>

      <main className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <form className="card p-5 sm:p-7" onSubmit={submit} noValidate>
            <div role="tablist" aria-label="Input type" className="mb-4 inline-flex gap-1 rounded-xl bg-stone-100 p-1 dark:bg-stone-800">
              {(['url', 'text'] as const).map((m) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} className="tab" onClick={() => { setMode(m); setError(''); }}>
                  {m === 'url' ? 'From a link' : 'Paste text'}
                </button>
              ))}
            </div>
            {mode === 'url' ? (
              <input className="field" type="url" inputMode="url" maxLength={2048} aria-label="Article address" placeholder="https://example.com/blog/article" value={url} onChange={(e) => setUrl(e.target.value)} />
            ) : (
              <textarea className="field h-44 resize-y" dir="auto" maxLength={100_000} aria-label="Article text" placeholder="Paste an article in English or Urdu. The first line can be its title." value={text} onChange={(e) => setText(e.target.value)} />
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-stone-500">
              <span>No article at hand?</span>
              <button type="button" className="btn !py-1" onClick={() => useSample(SAMPLE_EN)}>English sample</button>
              <button type="button" className="btn !py-1" onClick={() => useSample(SAMPLE_UR)}>Urdu sample</button>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-sm">
                Length
                <select className="field !w-auto !py-2 text-sm" value={length} onChange={(e) => setLength(e.target.value as Length)}>
                  <option value="short">Short</option>
                  <option value="medium">Medium</option>
                  <option value="long">Long</option>
                </select>
              </label>
              <button className="btn-primary w-full sm:w-auto" disabled={busy}>
                {busy && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden />}
                {busy ? 'Summarizing…' : 'Summarize'}
              </button>
            </div>
            {error && (
              <p role="alert" className="mt-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
                {error}
              </p>
            )}
          </form>
          <div ref={resultRef}>{record && <Result key={record.id} record={record} />}</div>
        </div>
        <History
          items={history}
          query={query}
          activeId={record?.id}
          onQuery={setQuery}
          onOpen={show}
          onDelete={(id) => remove(`/api/history?id=${encodeURIComponent(id)}`, (r) => r.id === id)}
          onClear={() => window.confirm('Delete all of your history?') && remove('/api/history?all=1', () => true)}
        />
      </main>
    </div>
  );
}
