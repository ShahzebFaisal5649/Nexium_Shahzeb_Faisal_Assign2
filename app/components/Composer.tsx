'use client';
import { useState } from 'react';
import { EXAMPLE_EN, EXAMPLE_UR } from '@/lib/examples';
import type { Length, SummaryRecord } from '@/lib/types';
import { useLibrary } from './library';
import { Icon } from './ui';

export default function Composer({ onDone }: { onDone: (record: SummaryRecord) => void }) {
  const { summarize, user, ready } = useLibrary();
  const [mode, setMode] = useState<'url' | 'text'>('url');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [length, setLength] = useState<Length>('medium');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;

  async function submit(event?: React.FormEvent) {
    event?.preventDefault();
    if (busy) return;
    let address = url.trim();
    if (mode === 'url' && address && !/^https?:/i.test(address)) address = `https://${address}`;
    const value = mode === 'url' ? address : text.trim();
    if (!value) return setError(mode === 'url' ? 'Enter a web address first.' : 'Paste some text first.');
    setBusy(true);
    setError('');
    try {
      onDone(await summarize({ [mode]: value, length }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const example = (value: string) => {
    setMode('text');
    setText(value);
    setError('');
  };

  return (
    <form className="composer" onSubmit={submit} noValidate onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && submit()}>
      <div role="tablist" aria-label="Input type" className="tabs">
        {(['url', 'text'] as const).map((m) => (
          <button key={m} type="button" role="tab" aria-selected={mode === m} className="tab" onClick={() => { setMode(m); setError(''); }}>
            {m === 'url' ? 'From a link' : 'Paste text'}
          </button>
        ))}
      </div>
      {mode === 'url' ? (
        <input className="field field-lg" type="url" inputMode="url" maxLength={2048} aria-label="Article address" placeholder="https://example.com/blog/article" value={url} onChange={(e) => setUrl(e.target.value)} />
      ) : (
        <>
          <textarea className="field h-44 resize-y !font-serif" dir="auto" maxLength={100_000} aria-label="Article text" placeholder="Paste an article in English or Urdu. The first line can be its title." value={text} onChange={(e) => setText(e.target.value)} />
          <p className="mt-1 text-sm text-muted">{words.toLocaleString()} words{words > 0 && words < 40 ? ', at least 40 are needed' : ''}. Ctrl+Enter summarizes.</p>
        </>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <div className="segment" role="group" aria-label="Summary length">
          {(['short', 'medium', 'long'] as const).map((l) => (
            <button key={l} type="button" aria-pressed={length === l} onClick={() => setLength(l)}>
              {l[0].toUpperCase() + l.slice(1)}
            </button>
          ))}
        </div>
        <button className="btn-primary ms-auto max-sm:w-full" disabled={busy || !ready}>
          {busy ? <span className="spinner" aria-hidden /> : <Icon name="arrow" />}
          {busy ? 'Summarizing' : 'Summarize'}
        </button>
      </div>
      {busy && <div className="progress" aria-hidden />}
      {error && <p role="alert" className="alert mt-3">{error}</p>}
      <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
        <span>No article at hand?</span>
        <button type="button" className="link" onClick={() => example(EXAMPLE_EN)}>Use an English example</button>
        <button type="button" className="link" onClick={() => example(EXAMPLE_UR)}>Use an Urdu example</button>
      </p>
      <p className="mt-2 text-sm text-muted">{user ? 'Saved to your account.' : 'No account needed. Saved on this device.'}</p>
    </form>
  );
}
