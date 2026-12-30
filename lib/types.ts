export type Length = 'short' | 'medium' | 'long';
export type Engine = 'gemini' | 'local';

export interface LanguageSummary {
  title: string;
  summary: string;
  keyPoints: string[];
}

/** One sentence of the article. `text` is kept only for the sentences the scorer picked. */
export interface SentenceMark {
  words: number;
  text?: string;
  /** How representative the built-in scorer found it, 0 to 1. Absent on older entries. */
  score?: number;
}

/** What the reader adds to a saved summary. */
export interface Meta {
  tags: string[];
  collection: string | null;
  note: string;
  starred: boolean;
  read: boolean;
}

export interface Collection {
  id: string;
  name: string;
}

export interface User {
  name: string;
  email: string;
  createdAt: string;
  hasRecoveryCode?: boolean;
}

export interface SummaryRecord {
  id: string;
  createdAt: string;
  url: string | null;
  sourceLanguage: 'en' | 'ur';
  engine: Engine;
  title: string;
  author: string | null;
  published: string | null;
  wordCount: number;
  summaryWordCount: number;
  /** null when no honest English version exists (Urdu source without Gemini) */
  en: LanguageSummary | null;
  /** null when no honest Urdu version exists (English source without Gemini) */
  ur: LanguageSummary | null;
  /** Word-list lookups for key terms. Not a translation. */
  glossary: { en: string; ur: string }[];
  notice: string | null;
  /** The article sentence by sentence, for the sentence map. Absent on older entries. */
  map?: SentenceMark[];
  meta?: Meta;
}
