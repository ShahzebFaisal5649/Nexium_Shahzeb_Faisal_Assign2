import { NextResponse, type NextRequest } from 'next/server';
import { assertSameOrigin, clientIp, errorResponse, rateLimit, visitor } from '@/lib/http';
import { archive, getStore, matches } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const who = visitor(request);
    const query = (request.nextUrl.searchParams.get('q') ?? '').slice(0, 200);
    const items = (await getStore().list(who.owner)).filter((r) => matches(r, query));
    return who.attach(NextResponse.json({ items }, { headers: { 'cache-control': 'no-store' } }));
  } catch (error) {
    return errorResponse(error);
  }
}

/** DELETE ?id=... removes one entry, DELETE ?all=1 removes all of this visitor's entries. */
export async function DELETE(request: NextRequest) {
  try {
    assertSameOrigin(request);
    rateLimit(`del:${clientIp(request)}`, 60);
    const who = visitor(request);
    const id = request.nextUrl.searchParams.get('id');
    if (id) {
      await getStore().remove(who.owner, id);
      await archive((articles) => articles.deleteMany({ owner: who.owner, recordId: id }));
    } else if (request.nextUrl.searchParams.get('all') === '1') {
      await getStore().clear(who.owner);
      await archive((articles) => articles.deleteMany({ owner: who.owner }));
    } else {
      return NextResponse.json({ error: 'Say which entry to delete.' }, { status: 400 });
    }
    return who.attach(NextResponse.json({ ok: true }));
  } catch (error) {
    return errorResponse(error);
  }
}
