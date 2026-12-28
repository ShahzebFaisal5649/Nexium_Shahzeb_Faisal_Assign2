import { randomUUID } from 'node:crypto';
import { UserError } from './errors';
import { extractArticle, type Article } from './extract';
import { geminiSummary } from './gemini';
import { glossaryFor } from './glossary';
import { localSummary } from './local-summary';
import { safeFetch } from './safe-fetch';
import { countWords, detectLanguage } from './text';
import type { Length, SummaryRecord } from './types';

export const MAX_TEXT = 100_000;
const MIN_WORDS = 40;

export type Input = { url?: string; text?: string; title?: string; length: Length };

async function load(input: Input): Promise<{ article: Article; url: string | null }> {
  if (input.url) {
    const page = await safeFetch(input.url);
    const article = page.contentType.startsWith('text/plain')
      ? { title: new URL(page.url).pathname.split('/').pop() || 'Text file', author: null, published: null, text: page.body }
      : extractArticle(page.body);
    return { article, url: page.url };
  }
  const text = (input.text ?? '').trim();
  const firstLine = text.split('\n')[0]?.trim() ?? '';
  // A short first line without end punctuation is a heading.
  const heading = firstLine.length <= 100 && !/[.!?۔؟]$/.test(firstLine) && text.includes('\n') ? firstLine : '';
  return {
    article: {
      title: input.title?.trim().slice(0, 200) || heading || `${firstLine.slice(0, 60)}${firstLine.length > 60 ? '…' : ''}`,
      author: null,
      published: null,
      text: heading ? text.slice(text.indexOf('\n') + 1).trim() : text,
    },
    url: null,
  };
}

export async function summarize(input: Input, apiKey = process.env.GEMINI_API_KEY): Promise<{ record: SummaryRecord; text: string }> {
  const { article, url } = await load(input);
  const text = article.text.slice(0, MAX_TEXT);
  const wordCount = countWords(text);
  if (wordCount < MIN_WORDS) {
    throw new UserError(
      url ? 'Not enough readable text was found on that page. Paste the article text instead.'
          : `Paste at least ${MIN_WORDS} words to summarize.`,
      422,
    );
  }

  const sourceLanguage = detectLanguage(text);
  const local = localSummary(text, article.title, input.length);
  const extract = { title: article.title, summary: local.summary, keyPoints: local.keyPoints };
  let result: Pick<SummaryRecord, 'engine' | 'en' | 'ur' | 'glossary' | 'notice'> | undefined;
  let failed = false;

  if (apiKey) {
    try {
      const ai = await geminiSummary({ title: article.title, text }, input.length, apiKey);
      result = { engine: 'gemini', ...ai, glossary: [], notice: null };
    } catch (error) {
      console.error('Gemini failed, using the local summarizer:', (error as Error).message);
      failed = true;
    }
  }

  if (!result) {
    const why = failed ? 'Gemini could not be reached' : 'Written summaries are not enabled on this server';
    result = {
      engine: 'local',
      en: sourceLanguage === 'en' ? extract : null,
      ur: sourceLanguage === 'ur' ? extract : null,
      glossary: sourceLanguage === 'en' ? glossaryFor(local.keywords) : [],
      notice:
        `${why}, so this summary is made of key sentences taken from the article. ` +
        `It cannot translate into ${sourceLanguage === 'en' ? 'Urdu' : 'English'}.`,
    };
  }

  const main = (sourceLanguage === 'ur' ? result.ur : result.en)!;
  const record: SummaryRecord = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    url,
    sourceLanguage,
    title: article.title,
    author: article.author,
    published: article.published,
    wordCount,
    summaryWordCount: countWords([main.summary, ...main.keyPoints].join(' ')),
    ...result,
    map: local.map,
  };
  return { record, text };
}
