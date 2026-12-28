import { createHash, randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { UserError } from './errors';

const COOKIE = 'visitor';
const hash = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 32);

export function visitor(request: NextRequest) {
  const existing = request.cookies.get(COOKIE)?.value;
  const token = existing && /^[a-f0-9]{48}$/.test(existing) ? existing : randomBytes(24).toString('hex');
  return {
    owner: hash(token),
    attach(response: NextResponse) {
      if (token !== existing) {
        response.cookies.set(COOKIE, token, {
          httpOnly: true,
          sameSite: 'lax',
          secure: request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https',
          maxAge: 60 * 60 * 24 * 365,
          path: '/',
        });
      }
      return response;
    },
  };
}

/** Rejects writes sent by other websites on a visitor's behalf. */
export function assertSameOrigin(request: NextRequest) {
  const origin = request.headers.get('origin');
  if (!origin) return;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  let originHost = '';
  try {
    originHost = new URL(origin).host;
  } catch {}
  if (originHost !== host) throw new UserError('Cross-site requests are not allowed.', 403);
}

const hits = new Map<string, number[]>();

/** Per-instance sliding window. Enough to stop casual abuse of the fetcher and the API key. */
export function rateLimit(key: string, limit: number, windowMs = 60_000, now = Date.now()) {
  if (hits.size > 5000) hits.clear();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) throw new UserError('Too many requests. Please wait a minute.', 429);
  recent.push(now);
  hits.set(key, recent);
}

export const clientIp = (request: NextRequest) =>
  request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local';

/** Reads a JSON object, stopping as soon as it exceeds the limit. */
export async function readJson(request: NextRequest, maxBytes: number): Promise<Record<string, unknown>> {
  if (!request.headers.get('content-type')?.startsWith('application/json')) {
    throw new UserError('Send the request as JSON.', 415);
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of (request.body ?? []) as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > maxBytes) throw new UserError('That text is too long.', 413);
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {}
  throw new UserError('The request was not valid JSON.');
}

export function errorResponse(error: unknown) {
  if (error instanceof UserError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(error);
  return NextResponse.json({ error: 'Something went wrong on the server.' }, { status: 500 });
}
