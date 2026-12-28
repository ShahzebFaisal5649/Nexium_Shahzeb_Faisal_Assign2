import { NextResponse, type NextRequest } from 'next/server';
import { newId, ownerOf, requireUser } from '@/lib/auth';
import { UserError } from '@/lib/errors';
import { assertSameOrigin, clientIp, errorResponse, rateLimit, readJson } from '@/lib/http';
import { ID } from '@/lib/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const LIMIT = 50;

async function guard(request: NextRequest) {
  assertSameOrigin(request);
  rateLimit(`collections:${clientIp(request)}`, 120);
  const { db, user } = await requireUser(request);
  return { db, owner: ownerOf(user.id), id: request.nextUrl.searchParams.get('id') ?? '' };
}

async function nameFrom(request: NextRequest) {
  const body = await readJson(request, 5_000);
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 60) : '';
  if (!name) throw new UserError('Give the collection a name.');
  return { name, id: typeof body.id === 'string' && ID.test(body.id) ? body.id : newId() };
}

export async function GET(request: NextRequest) {
  try {
    const { db, user } = await requireUser(request);
    const items = await db.query(
      'select id, name from blog_summarizer.collections where owner = $1 order by created_at, name',
      [ownerOf(user.id)],
    );
    return NextResponse.json({ items }, { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const { db, owner } = await guard(request);
    const { id, name } = await nameFrom(request);
    const [row] = await db.query('select count(*)::int as n from blog_summarizer.collections where owner = $1', [owner]);
    if (row.n >= LIMIT) throw new UserError(`You can keep up to ${LIMIT} collections.`);
    await db.query(
      'insert into blog_summarizer.collections (owner, id, name) values ($1, $2, $3) on conflict (owner, id) do nothing',
      [owner, id, name],
    );
    return NextResponse.json({ item: { id, name } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const { db, owner, id } = await guard(request);
    const { name } = await nameFrom(request);
    await db.query('update blog_summarizer.collections set name = $3 where owner = $1 and id = $2', [owner, id, name]);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Removing a collection keeps its summaries, they just stop belonging to it. */
export async function DELETE(request: NextRequest) {
  try {
    const { db, owner, id } = await guard(request);
    await db.tx(async (query) => {
      await query('delete from blog_summarizer.collections where owner = $1 and id = $2', [owner, id]);
      await query(
        `update blog_summarizer.summaries set meta = jsonb_set(meta, '{collection}', 'null')
         where owner = $1 and meta->>'collection' = $2`,
        [owner, id],
      );
    });
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
