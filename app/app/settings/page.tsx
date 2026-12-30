'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { backup, download } from '@/lib/export';
import { cleanMeta, cleanRecord } from '@/lib/validate';
import type { User } from '@/lib/types';
import { api, useLibrary } from '../../components/library';
import { chooseTheme, readChoice, type ThemeChoice } from '../../components/theme';
import { day, Loading } from '../../components/ui';

function Account({ user }: { user: User }) {
  const { setUser, toast, fail, signOut, reload } = useLibrary();
  const [name, setName] = useState(user.name);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [codePassword, setCodePassword] = useState('');
  const [code, setCode] = useState('');

  const act = (run: () => Promise<void>) => async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await run();
    } catch (e) {
      fail(e);
    }
  };

  return (
    <>
      <section className="card">
        <h2 className="h3">Account</h2>
        <p className="mt-1 text-sm text-muted">{user.email} · joined {day(user.createdAt)}</p>
        <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={act(async () => {
          const data = await api<{ user: User }>('/api/auth/profile', 'POST', { name });
          setUser(data.user);
          toast('Name saved.');
        })}>
          <label className="min-w-0 flex-1"><span className="label">Name</span><input className="field" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <button className="btn !min-h-11">Save name</button>
        </form>
        <button className="btn mt-4" onClick={signOut}>Sign out</button>
      </section>

      <section className="card">
        <h2 className="h3">Password</h2>
        <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={act(async () => {
          await api('/api/auth/password', 'POST', { password: current, next });
          setCurrent('');
          setNext('');
          toast('Password changed. Other devices are signed out.');
        })}>
          <label><span className="label">Current password</span><input className="field" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></label>
          <label><span className="label">New password, 8 characters or more</span><input className="field" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></label>
          <div><button className="btn" disabled={!current || next.length < 8}>Change password</button></div>
        </form>
      </section>

      <section className="card">
        <h2 className="h3">Recovery code</h2>
        <p className="mt-1 text-sm text-muted">
          No email is sent, so this code is how you reset a forgotten password. It works once.
          {user.hasRecoveryCode ? ' You have one; making a new one replaces it.' : ' You have none yet.'}
        </p>
        {code && <p className="note mt-3 font-mono text-lg font-bold tracking-wider">{code} <span className="block font-sans text-sm font-normal">Write it down now. It is shown only once.</span></p>}
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={act(async () => {
          const data = await api<{ code: string }>('/api/auth/recovery-code', 'POST', { password: codePassword });
          setCode(data.code);
          setCodePassword('');
          setUser({ ...user, hasRecoveryCode: true });
        })}>
          <label className="min-w-0 flex-1"><span className="label">Your password</span><input className="field" type="password" autoComplete="current-password" value={codePassword} onChange={(e) => setCodePassword(e.target.value)} /></label>
          <button className="btn !min-h-11" disabled={!codePassword}>{user.hasRecoveryCode ? 'Make a new code' : 'Create a code'}</button>
        </form>
      </section>

      <section className="card">
        <h2 className="h3">Delete account</h2>
        <p className="mt-1 text-sm text-muted">Removes your account, summaries, collections, followed blogs and public links for good.</p>
        {deleting ? (
          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={act(async () => {
            await api('/api/auth/delete', 'POST', { password: confirm });
            await reload();
            toast('Your account has been deleted.');
          })}>
            <label className="min-w-0 flex-1"><span className="label">Enter your password to confirm</span><input autoFocus className="field" type="password" autoComplete="current-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
            <button className="btn btn-danger !min-h-11" disabled={!confirm}>Delete for good</button>
            <button type="button" className="btn !min-h-11" onClick={() => setDeleting(false)}>Cancel</button>
          </form>
        ) : (
          <button className="btn btn-danger mt-3" onClick={() => setDeleting(true)}>Delete my account</button>
        )}
      </section>
    </>
  );
}

function PublicLinks() {
  const { fail, toast } = useLibrary();
  const [links, setLinks] = useState<{ token: string; title: string }[] | null>(null);
  useEffect(() => {
    api<{ items: { token: string; title: string }[] }>('/api/share').then((d) => setLinks(d.items), fail);
  }, [fail]);

  async function revoke(token: string) {
    try {
      await api(`/api/share?token=${token}`, 'DELETE');
      setLinks((l) => l!.filter((x) => x.token !== token));
      toast('The link no longer works.');
    } catch (e) {
      fail(e);
    }
  }

  return (
    <section className="card">
      <h2 className="h3">Public links</h2>
      {!links?.length ? (
        <p className="mt-1 text-base text-muted">{links ? 'You have not shared any summary. Use Share link on a summary to publish a read-only copy.' : 'Loading'}</p>
      ) : (
        <ul className="mt-3">
          {links.map((l) => (
            <li key={l.token} className="flex flex-wrap items-center gap-3 border-t border-line py-2">
              <a className="link min-w-0 flex-1 truncate" dir="auto" href={`/s/${l.token}`} target="_blank" rel="noopener">{l.title}</a>
              <button className="btn" onClick={() => revoke(l.token)}>Remove link</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Settings() {
  const { ready, user, accounts, items, collections, addItems, createCollection, setMeta, clearAll, toast, fail } = useLibrary();
  const [theme, setTheme] = useState<ThemeChoice>('system');
  useEffect(() => setTheme(readChoice()), []);

  async function restore(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 4_000_000) throw new Error('That file is too large to import.');
      const data = JSON.parse(await file.text().then((t) => t.replace(/^\ufeff/, '')));
      if (!Array.isArray(data?.items)) throw new Error('That is not a backup file from this app.');
      // Collections are matched by name, so importing twice does not double them.
      const ids = new Map<string, string>();
      const byName = new Map(collections.map((c) => [c.name, c.id]));
      for (const c of Array.isArray(data.collections) ? data.collections : []) {
        if (typeof c?.name !== 'string' || !c.name.trim()) continue;
        const id = byName.get(c.name) ?? createCollection(c.name);
        byName.set(c.name, id);
        ids.set(c.id, id);
      }
      const records = data.items.flatMap((raw: any) => {
        const record = cleanRecord(raw);
        if (!record) return [];
        const meta = cleanMeta(raw.meta);
        return [{ ...record, meta: { ...meta, collection: ids.get(meta.collection ?? '') ?? null } }];
      });
      if (!records.length) throw new Error('No summaries were found in that file.');
      const added = await addItems(records);
      toast(added ? `${added} ${added === 1 ? 'summary' : 'summaries'} imported.` : 'Everything in that file is already in your library.');
    } catch (e) {
      fail(e instanceof SyntaxError ? new Error('That file is not valid JSON.') : e);
    }
  }

  return (
    <div className="page">
      <div className="page-head"><h1>Settings</h1></div>
      {!ready ? (
        <Loading />
      ) : (
        <div className="max-w-[720px] space-y-4">
          {user ? (
            <Account key={user.email} user={user} />
          ) : (
            <section className="card">
              <h2 className="h3">Account</h2>
              {accounts ? (
                <>
                  <p className="mt-1 text-muted">Your library is saved on this device. With an account it follows you to other devices.</p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link href="/signup" className="btn-primary">Create an account</Link>
                    <Link href="/signin" className="btn !min-h-11">Sign in</Link>
                  </div>
                </>
              ) : (
                <p className="note mt-3">Accounts are unavailable right now. Your summaries are still saved on this device.</p>
              )}
            </section>
          )}

          {user && <PublicLinks />}

          <section className="card">
            <h2 className="h3">Appearance</h2>
            <div className="segment mt-3" role="group" aria-label="Theme">
              {(['system', 'light', 'dark'] as const).map((t) => (
                <button key={t} aria-pressed={theme === t} onClick={() => (setTheme(t), chooseTheme(t))}>{t[0].toUpperCase() + t.slice(1)}</button>
              ))}
            </div>
          </section>

          <section className="card">
            <h2 className="h3">Your data</h2>
            <p className="mt-1 text-sm text-muted">A backup holds your summaries, tags, notes and collections.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn" disabled={!items.length} onClick={() => download(backup(items, collections), 'summaries.json', 'application/json')}>Download backup</button>
              <label className="btn cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-accent">
                Import a backup
                <input type="file" accept="application/json,.json" className="sr-only" onChange={restore} />
              </label>
              <button className="btn btn-danger" disabled={!items.length} onClick={() => window.confirm('Delete every saved summary and its public links?') && clearAll()}>Delete all summaries</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
