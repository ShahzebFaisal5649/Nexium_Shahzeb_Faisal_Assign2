/** Cloth colours of the bound volumes, one per collection. Kept out of the three.js chunk. */
import type { Collection } from '@/lib/types';

export const BINDINGS = ['#c92b16', '#151515', '#1f4a5c', '#7a5a34', '#4b5a3a', '#5b2333'];
export const binding = (collections: Collection[], id: string | null | undefined) => {
  const at = collections.findIndex((c) => c.id === id);
  return at < 0 ? '#57534d' : BINDINGS[at % BINDINGS.length]!;
};
