import { metaOf, siteOf } from './insights';
import type { Collection, SummaryRecord } from './types';

export function markdown(record: SummaryRecord) {
  const parts = (['en', 'ur'] as const)
    .filter((lang) => record[lang])
    .map((lang) => {
      const s = record[lang]!;
      return `# ${s.title}\n\n${s.summary}\n\n${s.keyPoints.map((p) => `- ${p}`).join('\n')}`;
    });
  const meta = metaOf(record);
  const notes = [
    record.url && `Source: ${record.url}`,
    meta.tags.length ? `Tags: ${meta.tags.join(', ')}` : '',
    meta.note && `Note: ${meta.note}`,
  ].filter(Boolean);
  if (notes.length) parts.push(notes.join('\n'));
  return parts.join('\n\n---\n\n');
}

// A leading = + - @ would be run as a formula by a spreadsheet.
const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;

export function csv(items: SummaryRecord[], collections: Collection[]) {
  const names = new Map(collections.map((c) => [c.id, c.name]));
  const rows = items.map((r) => {
    const meta = metaOf(r);
    const main = (r.en ?? r.ur)!;
    return [
      r.createdAt, r.title, r.url ?? '', siteOf(r), r.sourceLanguage, r.wordCount, r.summaryWordCount,
      names.get(meta.collection ?? '') ?? '', meta.tags.join('; '), meta.read ? 'yes' : 'no', main.summary, meta.note,
    ].map(cell).join(',');
  });
  return ['Saved,Title,Address,Site,Language,Words,Summary words,Collection,Tags,Read,Summary,Note', ...rows].join('\r\n');
}

export const backup = (items: SummaryRecord[], collections: Collection[]) =>
  JSON.stringify({ app: 'blog-summarizer', version: 1, collections, items }, null, 2);

export function download(content: string, name: string, type = 'text/markdown') {
  const link = document.createElement('a');
  // The byte order mark lets spreadsheets read Urdu correctly.
  link.href = URL.createObjectURL(new Blob([type === 'text/csv' ? '\ufeff' : '', content], { type: `${type};charset=utf-8` }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
