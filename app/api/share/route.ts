import { randomBytes } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { ownerOf, requireUser } from '@/lib/auth';
import { UserError } from '@/lib/errors';
import { assertSameOrigin, clientIp, errorResponse, rateLimit, readJson } from '@/lib/http';
import { TOKEN } from '@/lib/share';
import { ID } from '@/lib/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const json = (data: unknown) => NextResponse.json(data, { headers: { 'cache-control': 'no-store' } });

/** Your public links. */
export async function GET(request: NextRequest) {
  try {
    const { db, user } = await requireUser(request);
    const items = await db.query(
      `select s.token, s.record->>'title' as title, m.id as "recordId" from blog_summarizer.shares s
       left join blog_summarizer.summaries m on m.owner = s.owner and m.source_key = s.source_key
       where s.owner = $1 order by s.created_at desc`,
      [ownerOf(user.id)],
    );
    return json({ items });
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST { id } publishes a read-only copy of one of your summaries, without tags or notes. */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    rateLimit(`share:${clientIp(request)}`, 30);
    const { db, user } = await requireUser(request);
    const id = (await readJson(request, 2_000)).id;
    const owner = ownerOf(user.id);
    const [found] = typeof id === 'string' && ID.test(id)
      ? await db.query('select source_key, record from blog_summarizer.summaries where owner = $1 and id = $2', [owner, id])
      : [];
    if (!found) throw new UserError('That summary is no longer in your library.', 404);
    const { meta: _private, map: _map, ...record } = found.record;
    // Sharing again refreshes the copy and keeps the same address.
    const [row] = await db.query(
      `insert into blog_summarizer.shares (token, owner, source_key, record) values ($1, $2, $3, $4::jsonb)
       on conflict (owner, source_key) do update set record = excluded.record returning token`,
      [randomBytes(18).toString('base64url'), owner, found.source_key, JSON.stringify(record)],
    );
    return json({ token: row.token });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    assertSameOrigin(request);
    rateLimit(`share:${clientIp(request)}`, 60);
    const { db, user } = await requireUser(request);
    const token = request.nextUrl.searchParams.get('token') ?? '';
    const gone = TOKEN.test(token)
      ? await db.query('delete from blog_summarizer.shares where owner = $1 and token = $2 returning token', [ownerOf(user.id), token])
      : [];
    if (!gone.length) throw new UserError('That link is already gone.', 404);
    return json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
