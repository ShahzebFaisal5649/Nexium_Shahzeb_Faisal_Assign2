import { NextResponse, type NextRequest } from 'next/server';
import { identity } from '@/lib/auth';
import { UserError } from '@/lib/errors';
import { assertSameOrigin, clientIp, errorResponse, rateLimit, readJson } from '@/lib/http';
import { MAX_TEXT, summarize, type Input } from '@/lib/pipeline';
import { accountStore, archive, getStore, sourceKey } from '@/lib/store';

export const runtime = 'nodejs';
export const maxDuration = 60;

function toInput(body: Record<string, unknown>): Input {
  const url = typeof body.url === 'string' ? body.url.trim() : '';
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const length = body.length === 'short' || body.length === 'long' ? body.length : 'medium';
  if (!url === !text) throw new UserError('Send either a web address or some text.');
  if (url.length > 2048) throw new UserError('That address is too long.');
  if (text.length > MAX_TEXT) throw new UserError('That text is too long.', 413);
  return { url: url || undefined, text: text || undefined, title: typeof body.title === 'string' ? body.title : undefined, length };
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    rateLimit(`ip:${clientIp(request)}`, 15);
    rateLimit('all', 120);
    const input = toInput(await readJson(request, MAX_TEXT * 4));
    const { record, text } = await summarize(input);

    let saved = true;
    // If the account cannot be checked the summary is still returned, just not saved.
    let who: Awaited<ReturnType<typeof identity>> | null = null;
    try {
      who = await identity(request);
      const { owner } = who;
      await (who.account ? accountStore() : getStore()).save(owner, record);
      await archive((articles) =>
        articles.updateOne(
          { owner, sourceKey: sourceKey(record) },
          { $set: { recordId: record.id, url: record.url, title: record.title, text, savedAt: new Date() } },
          { upsert: true },
        ),
      );
    } catch (error) {
      console.error('Could not save to history:', (error as Error).message);
      saved = false;
    }
    const response = NextResponse.json({ record, saved, account: who?.account ?? false });
    return who ? who.attach(response) : response;
  } catch (error) {
    return errorResponse(error);
  }
}
