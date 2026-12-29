'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { searchHistory } from '@/lib/browser-history';
import { useLibrary } from './library';
import { chooseTheme } from './theme';
import { Logo, Today } from './ui';

const NAV = [
  ['/app', 'Summarize'],
  ['/app/wire', 'The Wire'],
  ['/app/library', 'Library'],
  ['/app/collections', 'Collections'],
  ['/app/edition', 'Front page'],
  ['/app/compare', 'Compare'],
  ['/app/stats', 'Statistics'],
  ['/app/settings', 'Settings'],
] as const;

function CommandPalette({ close }: { close: () => void }) {
  const { items, user, signOut } = useLibrary();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => before?.focus();
  }, []);

  const go = (href: string) => () => router.push(href);
  const actions = [
    ...NAV.map(([href, label]) => ({ label: `Go to ${label}`, hint: 'Page', run: go(href) })),
    { label: 'Use light theme', hint: 'Theme', run: () => chooseTheme('light') },
    { label: 'Use dark theme', hint: 'Theme', run: () => chooseTheme('dark') },
    user ? { label: 'Sign out', hint: 'Account', run: () => void signOut() } : { label: 'Sign in', hint: 'Account', run: go('/signin') },
  ];
  const q = query.trim().toLowerCase();
  const results = [
    ...actions.filter((a) => a.label.toLowerCase().includes(q)),
    ...(q ? searchHistory(items, q) : items.slice(0, 4)).slice(0, 6).map((r) => ({ label: r.title, hint: 'Summary', run: go(`/app/item/${r.id}`) })),
  ];
  const chosen = Math.min(at, results.length - 1);
  const pick = (i: number) => {
    close();
    results[i]?.run();
  };

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="palette" role="dialog" aria-modal="true" aria-label="Search and commands">
        <input
          ref={input}
          className="field !border-0 !border-b !py-4"
          placeholder="Search your library or type a command"
          aria-label="Search your library or type a command"
          value={query}
          onChange={(e) => (setQuery(e.target.value), setAt(0))}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') (e.preventDefault(), setAt((chosen + 1) % Math.max(1, results.length)));
            if (e.key === 'ArrowUp') (e.preventDefault(), setAt((chosen - 1 + results.length) % Math.max(1, results.length)));
            if (e.key === 'Enter') pick(chosen);
            if (e.key === 'Escape') close();
            if (e.key === 'Tab') e.preventDefault();
          }}
        />
        <div role="listbox" className="max-h-[50vh] overflow-y-auto py-1">
          {results.map((r, i) => (
            <button key={`${r.hint}${r.label}${i}`} role="option" tabIndex={-1} aria-selected={i === chosen} onMouseMove={() => setAt(i)} onClick={() => pick(i)}>
              <span dir="auto" className="truncate">{r.label}</span>
              <span className="shrink-0 text-sm text-muted">{r.hint}</span>
            </button>
          ))}
          {!results.length && <p className="px-4 py-4 text-muted">Nothing matches.</p>}
        </div>
      </div>
    </div>
  );
}

export default function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { user, ready, items } = useLibrary();
  const [palette, setPalette] = useState(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette((open) => !open);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  const current = (href: string) =>
    path === href || (href !== '/app' && path.startsWith(href)) || (href === '/app/library' && path.startsWith('/app/item')) ? 'page' : undefined;

  return (
    <>
      <header className="mast">
        <div className="mast-strip">
          <span className="min-w-0 max-sm:hidden"><Today /></span>
          <button onClick={() => setPalette(true)} aria-label="Search and commands">
            Search<span className="max-md:hidden"> (Ctrl K)</span>
          </button>
          {!ready ? <span /> : user ? (
            <Link href="/app/settings" className="max-w-[45vw] truncate">{user.name}</Link>
          ) : (
            <Link href="/signin">Sign in</Link>
          )}
        </div>
        <div className="wrap flex justify-center"><Logo small /></div>
      </header>
      <div className="section-bar">
        <nav aria-label="Sections">
          {NAV.map(([href, label]) => (
            <Link key={href} href={href} className="nav-link" aria-current={current(href)}>
              {label}
              {href === '/app/library' && items.length > 0 && <span className="nav-count">{items.length}</span>}
            </Link>
          ))}
        </nav>
      </div>
      <main className="min-w-0">{children}</main>
      <p className="no-print wrap pb-6 pt-2 text-center font-sans text-xs text-muted">{user ? 'Saved to your account' : 'Saved on this device'}</p>
      {palette && <CommandPalette close={() => setPalette(false)} />}
    </>
  );
}
