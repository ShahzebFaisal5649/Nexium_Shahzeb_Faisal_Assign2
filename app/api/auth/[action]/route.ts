import { NextResponse, type NextRequest } from 'next/server';
import {
  accountsDb, endSession, findSession, hashPassword, limit, newId, newRecoveryCode, ownerOf, publicUser, recoveryHash,
  requireUser, sessionToken, startSession, verifyPassword, type Account,
} from '@/lib/auth';
import { getDb, type Db } from '@/lib/db';
import { UserError } from '@/lib/errors';
import { assertSameOrigin, clientIp, errorResponse, rateLimit, readJson, visitor } from '@/lib/http';
import { accountStore, getStore } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ action: string }> };
const json = (data: unknown) => NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });

// Used when the email is unknown, so both cases take about as long.
const DECOY = 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(64).toString('base64');

/** GET /api/auth/me: who is signed in, and whether accounts work on this server. */
export async function GET(request: NextRequest, { params }: Context) {
  try {
    if ((await params).action !== 'me') return NextResponse.json({ error: 'Not found.' }, { status: 404 });
    let user: Account | null = null;
    let accounts = false;
    try {
      const db = getDb();
      if (db) {
        const ready = await db;
        accounts = true;
        user = await findSession(ready, request);
      }
    } catch (error) {
      console.error('Database unavailable:', (error as Error).message);
      accounts = false;
    }
    return json({ user: user && publicUser(user), accounts, expired: !user && accounts && !!sessionToken(request) });
  } catch (error) {
    return errorResponse(error);
  }
}

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

function newPassword(value: unknown) {
  if (typeof value !== 'string' || value.length < 8) throw new UserError('Use a password of at least 8 characters.');
  if (value.length > 200) throw new UserError('That password is too long.');
  return value;
}

/** Moves what this browser saved while signed out into the account that just signed in. */
async function claim(request: NextRequest, userId: string) {
  try {
    const { owner } = visitor(request);
    const items = await getStore().list(owner);
    if (!items.length) return;
    await accountStore().importMany(ownerOf(userId), items);
    await getStore().clear(owner);
  } catch (error) {
    console.error('Could not move anonymous history:', (error as Error).message);
  }
}

async function signIn(db: Db, request: NextRequest, account: Account, keep: boolean, recoveryCode?: string) {
  if (keep) await claim(request, account.id);
  const response = json({ user: publicUser(account), recoveryCode });
  await startSession(db, request, response, account.id);
  return response;
}

export async function POST(request: NextRequest, { params }: Context) {
  try {
    assertSameOrigin(request);
    const { action } = await params;
    const ip = clientIp(request);
    rateLimit(`auth:${ip}`, 30);
    const body = await readJson(request, 10_000);
    const email = text(body.email, 200).toLowerCase();
    const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';

    if (action === 'signup') {
      const name = text(body.name, 80);
      if (!name) throw new UserError('Enter your name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserError('Enter a valid email address.');
      newPassword(body.password);
      const db = await accountsDb();
      await limit(db, `signup:${ip}`, 8, 3600);
      const id = newId();
      const [row] = await db.query(
        `insert into blog_summarizer.users (id, email, name, password) values ($1, $2, $3, $4)
         on conflict (email) do nothing returning created_at`,
        [id, email, name, await hashPassword(password)],
      );
      if (!row) throw new UserError('There is already an account with that email. Sign in instead.', 409);
      // Given at sign-up, so nobody has to remember to make one before they need it.
      const code = await newRecoveryCode(db, id);
      const account: Account = { id, email, name, password: '', createdAt: new Date(row.created_at).toISOString(), hasRecoveryCode: true };
      return signIn(db, request, account, body.keep === true, code);
    }

    if (action === 'signin') {
      if (!email || !password) throw new UserError('Enter your email and password.');
      const db = await accountsDb();
      await limit(db, `signin:${ip}`, 30, 900);
      await limit(db, `signin:${ip}:${email}`, 8, 900);
      const [row] = await db.query(
        'select id, email, name, password, created_at, recovery_hash is not null as recoverable from blog_summarizer.users where email = $1',
        [email],
      );
      const right = await verifyPassword(password, row?.password ?? DECOY);
      if (!row || !right) throw new UserError('That email and password do not match.', 401);
      const account: Account = { id: row.id, email: row.email, name: row.name, password: '', createdAt: new Date(row.created_at).toISOString(), hasRecoveryCode: row.recoverable };
      return signIn(db, request, account, body.keep === true);
    }

    if (action === 'recover') {
      const code = text(body.code, 40);
      if (!email || !code) throw new UserError('Enter your email and recovery code.');
      const hash = await hashPassword(newPassword(body.password));
      const db = await accountsDb();
      await limit(db, `recover:${ip}`, 10, 3600);
      await limit(db, `recover:${ip}:${email}`, 5, 900);
      // One statement, so a code cannot be used twice.
      const [row] = await db.query(
        `update blog_summarizer.users set password = $3, recovery_hash = null
         where email = $1 and recovery_hash = $2 returning id, email, name, created_at`,
        [email, recoveryHash(code), hash],
      );
      if (!row) throw new UserError('That email and recovery code do not match.', 401);
      // Whoever was signed in with the old password has to sign in again.
      await db.query('delete from blog_summarizer.sessions where user_id = $1', [row.id]);
      const next = await newRecoveryCode(db, row.id);
      const account: Account = { id: row.id, email: row.email, name: row.name, password: '', createdAt: new Date(row.created_at).toISOString(), hasRecoveryCode: true };
      return signIn(db, request, account, body.keep === true, next);
    }

    if (action === 'signout') {
      const response = json({ ok: true });
      await endSession(await accountsDb(), request, response);
      return response;
    }

    const { db, user } = await requireUser(request);

    if (action === 'profile') {
      const name = text(body.name, 80);
      if (!name) throw new UserError('Enter your name.');
      await db.query('update blog_summarizer.users set name = $2 where id = $1', [user.id, name]);
      return json({ user: publicUser({ ...user, name }) });
    }

    if (action === 'password' || action === 'delete' || action === 'recovery-code') {
      await limit(db, `password:${user.id}`, 8, 900);
      if (!(await verifyPassword(password, user.password))) throw new UserError('Your current password is not right.', 403);
      if (action === 'recovery-code') return json({ code: await newRecoveryCode(db, user.id) });
      if (action === 'password') {
        const hash = await hashPassword(newPassword(body.next));
        await db.query('update blog_summarizer.users set password = $2 where id = $1', [user.id, hash]);
        // Every other device has to sign in again.
        await db.query('delete from blog_summarizer.sessions where user_id = $1', [user.id]);
        const response = json({ ok: true });
        await startSession(db, request, response, user.id);
        return response;
      }
      await db.tx(async (query) => {
        await query('delete from blog_summarizer.summaries where owner = $1', [ownerOf(user.id)]);
        await query('delete from blog_summarizer.collections where owner = $1', [ownerOf(user.id)]);
        await query('delete from blog_summarizer.feeds where owner = $1', [ownerOf(user.id)]);
        await query('delete from blog_summarizer.shares where owner = $1', [ownerOf(user.id)]);
        await query('delete from blog_summarizer.users where id = $1', [user.id]);
      });
      const response = json({ ok: true });
      await endSession(db, request, response);
      return response;
    }

    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  } catch (error) {
    return errorResponse(error);
  }
}
