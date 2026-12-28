export const countWords = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

export function detectLanguage(text: string): 'en' | 'ur' {
  const arabic = text.match(/[\u0600-\u06FF]/g)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  return arabic > latin ? 'ur' : 'en';
}

const ABBREVIATIONS = /\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|U\.S|U\.K|No|Fig)\./g;

export function splitSentences(text: string): string[] {
  return text
    .replace(ABBREVIATIONS, (m) => m.replace(/\./g, '\u0001'))
    .split(/\n+|(?<=[.!?۔؟]["'”’)]?)\s+/)
    .map((s) => s.replace(/\u0001/g, '.').trim())
    .filter(Boolean);
}
