import { NextResponse, type NextRequest } from 'next/server';
import { identity, requireUser, ownerOf } from '@/lib/auth';
import { UserError } from '@/lib/errors';
import { assertSameOrigin, clientIp, errorResponse, rateLimit, readJson } from '@/lib/http';
import { accountStore, archive, getStore, matches } from '@/lib/store';
import { cleanMeta, cleanRecord, ID } from '@/lib/validate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const who = await identity(request);
    const query = (request.nextUrl.searchParams.get('q') ?? '').slice(0, 200);
    const store = who.account ? accountStore() : getStore();
    const items = (await store.list(who.owner)).filter((r) => matches(r, query));
    return who.attach(NextResponse.json({ items, account: who.account }, { headers: { 'cache-control': 'no-store' } }));
  } catch (error) {
    return errorResponse(error);
  }
}

/** DELETE ?id=... removes one entry, DELETE ?all=1 removes all of the requester's entries. */
export async function DELETE(request: NextRequest) {
  try {
    assertSameOrigin(request);
    rateLimit(`del:${clientIp(request)}`, 120);
    const who = await identity(request);
    const store = who.account ? accountStore() : getStore();
    const id = request.nextUrl.searchParams.get('id');
    if (id) {
      await store.remove(who.owner, id);
      await archive((articles) => articles.deleteMany({ owner: who.owner, recordId: id }));
    } else if (request.nextUrl.searchParams.get('all') === '1') {
      await store.clear(who.owner);
      await archive((articles) => articles.deleteMany({ owner: who.owner }));
    } else {
      return NextResponse.json({ error: 'Say which entry to delete.' }, { status: 400 });
    }
    return who.attach(NextResponse.json({ ok: true }));
  } catch (error) {
    return errorResponse(error);
  }
}

/** PATCH ?id=... changes the tags, note, collection and flags on one of your summaries. */
export async function PATCH(request: NextRequest) {
  try {
    assertSameOrigin(request);
    rateLimit(`meta:${clientIp(request)}`, 240);
    const { user } = await requireUser(request);
    const id = request.nextUrl.searchParams.get('id') ?? '';
    const meta = cleanMeta((await readJson(request, 40_000)).meta);
    if (!ID.test(id) || !(await accountStore().setMeta(ownerOf(user.id), id, meta))) {
      throw new UserError('That summary is no longer in your library.', 404);
    }
    return NextResponse.json({ ok: true, meta });
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST { items } adds summaries saved on a device (or in a backup file) to your account. */
export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    rateLimit(`import:${clientIp(request)}`, 20);
    const { user } = await requireUser(request);
    const body = await readJson(request, 4_000_000);
    if (!Array.isArray(body.items)) throw new UserError('There is nothing to import.');
    const records = body.items.slice(0, 500).flatMap((item) => {
      const record = cleanRecord(item);
      return record ? [{ ...record, meta: cleanMeta((item as { meta?: unknown }).meta) }] : [];
    });
    const added = await accountStore().importMany(ownerOf(user.id), records);
    return NextResponse.json({ added });
  } catch (error) {
    return errorResponse(error);
  }
}
