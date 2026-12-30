'use client';
/**
 * The reader's library. Signed out it lives in this browser (and, best effort, in the
 * anonymous server history). Signed in it lives only in the account.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  mergeHistory, readCollections, readFeeds, readLocal, recordKey, writeCollections, writeFeeds, writeLocal,
} from '@/lib/browser-history';
import { metaOf } from '@/lib/insights';
import type { Collection, Length, Meta, SummaryRecord, User } from '@/lib/types';

export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new Error('Could not reach the server. Check your connection.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? `The request failed (${response.status}).`);
  return data as T;
}

export const storage = () => {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => {} };
  }
};

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  bad?: boolean;
}

function useLibraryState() {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accounts, setAccounts] = useState(true);
  const [items, setItems] = useState<SummaryRecord[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  // Current values for callbacks that outlive a render.
  const now = useRef({ user, items, collections });
  now.current = { user, items, collections };
  const serial = useRef(0);

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const toast = useCallback(
    (text: string, extra: Partial<Toast> = {}) => {
      const id = ++serial.current;
      setToasts((t) => [...t.slice(-2), { id, text, ...extra }]);
      setTimeout(() => dismiss(id), extra.action ? 8000 : 4500);
    },
    [dismiss],
  );
  const fail = useCallback((error: unknown) => toast((error as Error).message, { bad: true }), [toast]);

  const putItems = useCallback((next: SummaryRecord[]) => {
    now.current.items = next;
    setItems(next);
    if (!now.current.user) writeLocal(storage(), next);
  }, []);
  const putCollections = useCallback((next: Collection[]) => {
    now.current.collections = next;
    setCollections(next);
    if (!now.current.user) writeCollections(storage(), next);
  }, []);

  const load = useCallback(async () => {
    const me = await api<{ user: User | null; accounts: boolean; expired?: boolean }>('/api/auth/me').catch(() => null);
    const signedIn = me?.user ?? null;
    now.current.user = signedIn;
    setUser(signedIn);
    setAccounts(me?.accounts ?? false);
    if (me?.expired) toast('Your session ended. Sign in again to see your library.');
    if (signedIn) {
      try {
        const [history, lists] = await Promise.all([
          api<{ items: SummaryRecord[] }>('/api/history'),
          api<{ items: Collection[] }>('/api/collections'),
        ]);
        putItems(history.items);
        putCollections(lists.items);
      } catch (error) {
        putItems([]);
        putCollections([]);
        fail(error);
      }
      setReady(true);
    } else {
      putItems(readLocal(storage()));
      putCollections(readCollections(storage()));
      setReady(true);
      try {
        const { items: server } = await api<{ items: SummaryRecord[] }>('/api/history');
        putItems(mergeHistory(readLocal(storage()), server));
      } catch {
        // The browser copy is already on screen.
      }
    }
  }, [fail, putCollections, putItems, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const summarize = useCallback(
    async (input: { url?: string; text?: string; length: Length }) => {
      const data = await api<{ record: SummaryRecord; saved: boolean; account: boolean }>('/api/summarize', 'POST', input);
      if (now.current.user && !data.account) {
        await load();
      }
      const before = now.current.items.find((r) => recordKey(r) === recordKey(data.record));
      const record = before?.meta ? { ...data.record, meta: before.meta } : data.record;
      putItems([record, ...now.current.items.filter((r) => recordKey(r) !== recordKey(record))]);
      if (now.current.user && !data.saved) toast('The summary could not be saved to your account.', { bad: true });
      return record;
    },
    [load, putItems, toast],
  );

  const setMeta = useCallback(
    async (id: string, change: Partial<Meta>) => {
      const target = now.current.items.find((r) => r.id === id);
      if (!target) return;
      const meta = { ...metaOf(target), ...change };
      putItems(now.current.items.map((r) => (r.id === id ? { ...r, meta } : r)));
      if (now.current.user) {
        try {
          await api(`/api/history?id=${encodeURIComponent(id)}`, 'PATCH', { meta });
        } catch (error) {
          fail(error);
          load();
        }
      }
    },
    [fail, load, putItems],
  );

  /** Puts records back into the account or this device. Existing entries are left alone. */
  const addItems = useCallback(
    async (records: SummaryRecord[]) => {
      const before = now.current.items.length;
      putItems(mergeHistory(now.current.items, records));
      if (now.current.user) {
        const { added } = await api<{ added: number }>('/api/history', 'POST', { items: records });
        const { items: fresh } = await api<{ items: SummaryRecord[] }>('/api/history');
        putItems(fresh);
        return added;
      }
      return now.current.items.length - before;
    },
    [putItems],
  );

  const remove = useCallback(
    (ids: string[]) => {
      const gone = now.current.items.filter((r) => ids.includes(r.id));
      if (!gone.length) return;
      putItems(now.current.items.filter((r) => !ids.includes(r.id)));
      const done = Promise.all(gone.map((r) => api(`/api/history?id=${encodeURIComponent(r.id)}`, 'DELETE'))).catch(fail);
      toast(gone.length === 1 ? 'Summary deleted.' : `${gone.length} summaries deleted.`, {
        action: { label: 'Undo', run: () => void done.then(() => addItems(gone)).catch(fail) },
      });
    },
    [addItems, fail, putItems, toast],
  );

  const clearAll = useCallback(async () => {
    try {
      await api('/api/history?all=1', 'DELETE');
      putItems([]);
      toast('Your library is empty now.');
    } catch (error) {
      fail(error);
    }
  }, [fail, putItems, toast]);

  const createCollection = useCallback(
    (name: string) => {
      const item = { id: crypto.randomUUID(), name: name.trim().slice(0, 60) };
      putCollections([...now.current.collections, item]);
      if (now.current.user) api('/api/collections', 'POST', item).catch((e) => (fail(e), load()));
      return item.id;
    },
    [fail, load, putCollections],
  );
  const renameCollection = useCallback(
    (id: string, name: string) => {
      putCollections(now.current.collections.map((c) => (c.id === id ? { ...c, name: name.trim().slice(0, 60) } : c)));
      if (now.current.user) api(`/api/collections?id=${id}`, 'PATCH', { name }).catch((e) => (fail(e), load()));
    },
    [fail, load, putCollections],
  );
  const deleteCollection = useCallback(
    (id: string) => {
      putCollections(now.current.collections.filter((c) => c.id !== id));
      putItems(now.current.items.map((r) => (r.meta?.collection === id ? { ...r, meta: { ...r.meta, collection: null } } : r)));
      if (now.current.user) api(`/api/collections?id=${id}`, 'DELETE').catch((e) => (fail(e), load()));
    },
    [fail, load, putCollections, putItems],
  );

  /** Sign up or in. With `keep`, what this device saved moves into the account. */
  const enter = useCallback(
    async (action: 'signup' | 'signin' | 'recover', form: { email: string; password: string; name?: string; code?: string; keep: boolean }) => {
      const local = form.keep ? readLocal(storage()) : [];
      const follows = form.keep ? readFeeds(storage()) : [];
      const lists = form.keep ? readCollections(storage()) : [];
      const { recoveryCode } = await api<{ recoveryCode?: string }>(`/api/auth/${action}`, 'POST', form);
      try {
        for (const list of lists) await api('/api/collections', 'POST', list);
        for (const feed of follows) await api('/api/wire', 'POST', feed);
        // Device copies carry tags and notes, so they replace the bare anonymous ones.
        if (local.length) {
          await api('/api/history', 'POST', { items: local });
          const { items: stored } = await api<{ items: SummaryRecord[] }>('/api/history');
          for (const record of local.filter((r) => r.meta)) {
            const match = stored.find((s) => recordKey(s) === recordKey(record));
            if (match && !match.meta) await api(`/api/history?id=${match.id}`, 'PATCH', { meta: record.meta });
          }
        }
        if (form.keep) {
          writeLocal(storage(), []);
          writeCollections(storage(), []);
          writeFeeds(storage(), []);
        }
      } catch (error) {
        toast(`Signed in, but the summaries on this device could not all be moved: ${(error as Error).message}`, { bad: true });
      }
      await load();
      return recoveryCode;
    },
    [load, toast],
  );

  const signOut = useCallback(async () => {
    try {
      await api('/api/auth/signout', 'POST', {});
      await load();
      toast('Signed out.');
    } catch (error) {
      fail(error);
    }
  }, [fail, load, toast]);

  return {
    ready, user, accounts, items, collections, toasts, toast, fail, dismiss, reload: load, setUser,
    summarize, setMeta, addItems, remove, clearAll, createCollection, renameCollection, deleteCollection, enter, signOut,
  };
}

const Context = createContext<ReturnType<typeof useLibraryState> | null>(null);

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const state = useLibraryState();
  return (
    <Context.Provider value={state}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {state.toasts.map((t) => (
          <div key={t.id} className={`toast ${t.bad ? 'toast-bad' : ''}`}>
            <span>{t.text}</span>
            {t.action && (
              <button onClick={() => (t.action!.run(), state.dismiss(t.id))} className="toast-action">
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </Context.Provider>
  );
}

export const useLibrary = () => useContext(Context)!;
