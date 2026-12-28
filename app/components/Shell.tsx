'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { searchHistory } from '@/lib/browser-history';
import { useLibrary } from './library';
import { chooseTheme } from './theme';
import { Icon, Logo } from './ui';

const NAV = [
  ['/app', 'Summarize', 'plus'],
  ['/app/library', 'Library', 'library'],
  ['/app/collections', 'Collections', 'folder'],
  ['/app/compare', 'Compare', 'compare'],
  ['/app/stats', 'Statistics', 'chart'],
  ['/app/settings', 'Settings', 'settings'],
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

  const account = !ready ? null : user ? (
    <Link href="/app/settings" className="flex min-w-0 items-center gap-2 text-sm font-semibold">
      <Icon name="user" /> <span className="truncate">{user.name}</span>
    </Link>
  ) : (
    <Link href="/signin" className="flex items-center gap-2 text-sm font-semibold">
      <Icon name="user" /> Sign in
    </Link>
  );

  return (
    <div className="shell">
      <header className="side">
        <div className="flex items-center justify-between gap-2 px-4 py-2 lg:px-0 lg:py-0">
          <Logo />
          <div className="flex items-center lg:hidden">
            <button className="icon-btn" onClick={() => setPalette(true)} aria-label="Search and commands">
              <Icon name="search" />
            </button>
            <span className="max-w-[9rem] [&_span]:max-sm:hidden">{account}</span>
          </div>
        </div>
        <button className="btn mt-5 !justify-between text-muted max-lg:!hidden" onClick={() => setPalette(true)}>
          <span className="flex items-center gap-2"><Icon name="search" size={16} /> Search</span>
          <kbd className="text-xs">Ctrl K</kbd>
        </button>
        <nav aria-label="Library">
          {NAV.map(([href, label, icon]) => (
            <Link key={href} href={href} className="nav-link" aria-current={current(href)}>
              <Icon name={icon} size={17} />
              {label}
              {href === '/app/library' && items.length > 0 && <span className="ms-auto ps-1 text-xs tabular-nums max-lg:hidden">{items.length}</span>}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-line pt-3 max-lg:hidden">
          {account}
          <p className="mt-1 text-xs text-muted">{user ? 'Saved to your account' : 'Saved on this device'}</p>
        </div>
      </header>
      <main className="min-w-0">{children}</main>
      {palette && <CommandPalette close={() => setPalette(false)} />}
    </div>
  );
}
