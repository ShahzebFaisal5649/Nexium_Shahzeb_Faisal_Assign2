'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLibrary } from './library';
import { Logo } from './ui';

export default function AuthForm({ mode }: { mode: 'signin' | 'signup' }) {
  const { enter, user, ready, accounts, items } = useLibrary();
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', password: '', keep: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const joining = mode === 'signup';
  const set = (key: 'name' | 'email' | 'password') => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await enter(mode, form);
      router.push('/app/library');
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="mast border-b-[3px] border-ink"><div className="wrap flex justify-center"><Logo /></div></header>
      <main className="wrap flex flex-1 items-start justify-center py-8 sm:py-16">
        <div className="card card-rule rise w-full max-w-[430px]">
          <p className="kicker mb-1">{joining ? 'Subscribe' : 'Reader sign in'}</p>
          <h1 className="text-3xl tracking-tight">{joining ? 'Create your account' : 'Sign in'}</h1>
          {ready && user ? (
            <>
              <p className="mt-3 text-muted">You are signed in as {user.name}.</p>
              <Link href="/app/library" className="btn-primary mt-5">Open your library</Link>
            </>
          ) : ready && !accounts ? (
            <>
              <p className="note mt-4">Accounts are unavailable right now. You can still summarize, and your library is saved on this device.</p>
              <Link href="/app" className="btn-primary mt-5">Continue without an account</Link>
            </>
          ) : (
            <form onSubmit={submit} className="mt-5 space-y-4" noValidate>
              {joining && <label className="block"><span className="label">Name</span><input className="field" autoComplete="name" maxLength={80} value={form.name} onChange={set('name')} /></label>}
              <label className="block"><span className="label">Email</span><input className="field" type="email" autoComplete="email" maxLength={200} value={form.email} onChange={set('email')} /></label>
              <label className="block">
                <span className="label">Password</span>
                <input className="field" type="password" autoComplete={joining ? 'new-password' : 'current-password'} maxLength={200} value={form.password} onChange={set('password')} />
                {joining && <span className="mt-1 block text-sm text-muted">At least 8 characters. Keep it safe: there is no password reset by email yet.</span>}
              </label>
              {items.length > 0 && (
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="check !ms-0 mt-0.5" checked={form.keep} onChange={(e) => setForm((f) => ({ ...f, keep: e.target.checked }))} />
                  Move the {items.length === 1 ? 'summary' : `${items.length} summaries`} saved on this device into my account
                </label>
              )}
              {error && <p role="alert" className="alert">{error}</p>}
              <button className="btn-primary w-full" disabled={busy || !ready}>
                {busy && <span className="spinner" aria-hidden />}
                {joining ? 'Create account' : 'Sign in'}
              </button>
              <p className="text-sm text-muted">
                {joining ? 'Already have an account? ' : 'New here? '}
                <Link className="link" href={joining ? '/signin' : '/signup'}>{joining ? 'Sign in' : 'Create an account'}</Link>
              </p>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
