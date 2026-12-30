'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useLibrary } from './library';
import { Logo } from './ui';

export default function AuthForm({ mode }: { mode: 'signin' | 'signup' | 'recover' }) {
  const { enter, user, ready, accounts, items } = useLibrary();
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', password: '', code: '', keep: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const joining = mode === 'signup';
  const recovering = mode === 'recover';
  // Set after sign-up or a reset: the new recovery code is shown once before going on.
  const [code, setCode] = useState('');
  const [copied, setCopied] = useState(false);
  const set = (key: 'name' | 'email' | 'password' | 'code') => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const recoveryCode = await enter(mode, form);
      if (recoveryCode) {
        setCode(recoveryCode);
        setBusy(false);
      } else router.push('/app/library');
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
          <p className="kicker mb-1">{joining ? 'Subscribe' : recovering ? 'Forgotten password' : 'Reader sign in'}</p>
          <h1 className="text-3xl tracking-tight">{code ? 'Save your recovery code' : joining ? 'Create your account' : recovering ? 'Reset your password' : 'Sign in'}</h1>
          {code ? (
            <>
              <p className="mt-3 text-muted">No email is sent. If you forget your password, this code is the only way back in. It is shown only once.</p>
              <p className="note mt-4 text-center font-mono text-lg font-bold tracking-wider" data-testid="recovery-code">{code}</p>
              <button type="button" className="btn mt-4 w-full" onClick={() => navigator.clipboard.writeText(code).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy the code'}</button>
              <button type="button" className="btn-primary mt-3 w-full" onClick={() => router.push('/app/library')}>I have saved it, continue</button>
            </>
          ) : ready && user ? (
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
              {recovering && (
                <label className="block">
                  <span className="label">Recovery code</span>
                  <input className="field uppercase" autoComplete="off" maxLength={40} value={form.code} onChange={set('code')} />
                  <span className="mt-1 block text-sm text-muted">The code shown when you signed up, or the latest one made in Settings.</span>
                </label>
              )}
              <label className="block">
                <span className="label">{recovering ? 'New password' : 'Password'}</span>
                <input className="field" type="password" autoComplete={joining || recovering ? 'new-password' : 'current-password'} maxLength={200} value={form.password} onChange={set('password')} />
                {(joining || recovering) && <span className="mt-1 block text-sm text-muted">At least 8 characters.</span>}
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
                {joining ? 'Create account' : recovering ? 'Set new password' : 'Sign in'}
              </button>
              <p className="text-sm text-muted">
                {joining ? 'Already have an account? ' : 'New here? '}
                <Link className="link" href={joining ? '/signin' : '/signup'}>{joining ? 'Sign in' : 'Create an account'}</Link>
              </p>
              {mode !== 'signup' && (
                <p className="text-sm"><Link className="link" href={recovering ? '/signin' : '/recover'}>{recovering ? 'Back to sign in' : 'Forgot password'}</Link></p>
              )}
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
