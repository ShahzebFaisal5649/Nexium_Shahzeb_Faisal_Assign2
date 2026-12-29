import { NextResponse, type NextRequest } from 'next/server';
import { ownerOf, requireUser } from '@/lib/auth';
import { UserError } from '@/lib/errors';
import { readFeed } from '@/lib/feed';
import { assertSameOrigin, clientIp, errorResponse, rateLimit, readJson } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const LIMIT = 20;
const json = (data: unknown) => NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });

/** GET ?url= reads a feed (no account needed). Without ?url= it lists the blogs your account follows. */
export async function GET(request: NextRequest) {
  try {
    const url = request.nextUrl.searchParams.get('url');
    if (url !== null) {
      assertSameOrigin(request);
      rateLimit(`feed:${clientIp(request)}`, 40);
      rateLimit('feed:all', 200);
      if (url.length > 2048) throw new UserError('That address is too long.');
      return json({ feed: await readFeed(url) });
    }
    const { db, user } = await requireUser(request);
    const items = await db.query('select url, title from blog_summarizer.feeds where owner = $1 order by created_at, title', [ownerOf(user.id)]);
    return json({ items });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    rateLimit(`follow:${clientIp(request)}`, 60);
    const { db, user } = await requireUser(request);
    const body = await readJson(request, 6_000);
    const url = typeof body.url === 'string' ? body.url.trim() : '';
    if (!/^https?:\/\/\S+$/i.test(url) || url.length > 2048) throw new UserError('That is not a web address.');
    const title = (typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '') || url;
    const owner = ownerOf(user.id);
    const [row] = await db.query('select count(*)::int as n from blog_summarizer.feeds where owner = $1', [owner]);
    if (row.n >= LIMIT) throw new UserError(`You can follow up to ${LIMIT} blogs.`);
    await db.query('insert into blog_summarizer.feeds (owner, url, title) values ($1, $2, $3) on conflict (owner, url) do nothing', [owner, url, title]);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    assertSameOrigin(request);
    rateLimit(`follow:${clientIp(request)}`, 60);
    const { db, user } = await requireUser(request);
    await db.query('delete from blog_summarizer.feeds where owner = $1 and url = $2', [ownerOf(user.id), request.nextUrl.searchParams.get('url') ?? '']);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
