/** Accounts: scrypt password hashes and server-side sessions, stored by hash. */
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { NextRequest, NextResponse } from 'next/server';
import { getDb, type Db } from './db';
import { UserError } from './errors';
import { visitor } from './http';
import type { User } from './types';

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;
const COOKIE = 'session';
const DAYS = 30;
const sha = (value: string) => createHash('sha256').update(value).digest('hex');

export const UNAVAILABLE = 'Accounts are unavailable right now. Summaries are still saved on this device.';

export async function accountsDb(): Promise<Db> {
  try {
    const db = getDb();
    if (db) return await db;
  } catch (error) {
    console.error('Database unavailable:', (error as Error).message);
  }
  throw new UserError(UNAVAILABLE, 503);
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string) {
  const [, salt, hash] = stored.split('$');
  const expected = Buffer.from(hash ?? '', 'base64');
  if (!expected.length) return false;
  const actual = await scryptAsync(password, Buffer.from(salt, 'base64'), expected.length);
  return timingSafeEqual(actual, expected);
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const recoveryHash = (code: string) => sha(code.replace(/[\s-]/g, '').toUpperCase());

/** A new code replaces the old one. It is shown once; only its hash is stored. */
export async function newRecoveryCode(db: Db, userId: string) {
  const code = [...randomBytes(12)].map((byte) => LETTERS[byte % 32]).join('');
  await db.query('update blog_summarizer.users set recovery_hash = $2 where id = $1', [userId, recoveryHash(code)]);
  return code.match(/.{4}/g)!.join(' ');
}

/** Counted in the database, so the limit holds across server instances. */
export async function limit(db: Db, key: string, max: number, seconds: number) {
  const [row] = await db.query(
    `insert into blog_summarizer.rate_limits as r (key, count, reset_at)
     values ($1, 1, now() + make_interval(secs => $2))
     on conflict (key) do update set
       count = case when r.reset_at < now() then 1 else r.count + 1 end,
       reset_at = case when r.reset_at < now() then excluded.reset_at else r.reset_at end
     returning count`,
    [sha(key), seconds],
  );
  if (row.count > max) throw new UserError('Too many attempts. Please wait a few minutes and try again.', 429);
}

const secure = (request: NextRequest) =>
  request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';

export const sessionToken = (request: NextRequest) => {
  const token = request.cookies.get(COOKIE)?.value;
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
};

export async function startSession(db: Db, request: NextRequest, response: NextResponse, userId: string) {
  const token = randomBytes(32).toString('hex');
  await db.query('delete from blog_summarizer.sessions where expires_at < now()');
  await db.query(
    'insert into blog_summarizer.sessions (token_hash, user_id, expires_at) values ($1, $2, now() + make_interval(days => $3))',
    [sha(token), userId, DAYS],
  );
  response.cookies.set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: secure(request), maxAge: DAYS * 86_400, path: '/' });
}

export async function endSession(db: Db, request: NextRequest, response: NextResponse) {
  const token = sessionToken(request);
  if (token) await db.query('delete from blog_summarizer.sessions where token_hash = $1', [sha(token)]);
  response.cookies.delete(COOKIE);
  // A fresh anonymous identity, so the next person at this device starts empty.
  response.cookies.delete('visitor');
}

export interface Account extends User {
  id: string;
  password: string;
}

export async function findSession(db: Db, request: NextRequest): Promise<Account | null> {
  const token = sessionToken(request);
  if (!token) return null;
  const [row] = await db.query(
    `select u.id, u.email, u.name, u.password, u.created_at, u.recovery_hash is not null as recoverable
     from blog_summarizer.sessions s
     join blog_summarizer.users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()`,
    [sha(token)],
  );
  if (!row) return null;
  return { id: row.id, email: row.email, name: row.name, password: row.password, createdAt: new Date(row.created_at).toISOString(), hasRecoveryCode: row.recoverable };
}

export async function requireUser(request: NextRequest) {
  const db = await accountsDb();
  const user = await findSession(db, request);
  if (!user) throw new UserError('Sign in to continue.', 401);
  return { db, user };
}

export const publicUser = ({ name, email, createdAt, hasRecoveryCode }: Account): User => ({ name, email, createdAt, hasRecoveryCode });
export const ownerOf = (userId: string) => `u:${userId}`;
export const newId = () => randomUUID();

/** Whose history a request is about: the signed-in account, or this browser's anonymous cookie. */
export async function identity(request: NextRequest) {
  const anonymous = visitor(request);
  if (!sessionToken(request) || !getDb()) return { ...anonymous, account: false };
  // If the database cannot answer, fail rather than silently show or write anonymous history.
  const user = await findSession(await accountsDb(), request);
  if (!user) return { ...anonymous, account: false };
  return { owner: ownerOf(user.id), account: true, attach: <T extends NextResponse>(response: T) => response };
}
