import { api } from './base.ts';
import { bookmarkKey, persist, resetReadCache, store, type Bookmark, type Progress } from './state.ts';

/** O que vai para o arquivo da pasta sincronizada. Preferencias ficam por maquina. */
export interface SyncPayload {
  version: 1;
  updatedAt: number;
  favorites: typeof store.favorites;
  progress: Record<string, Progress>;
  read: Record<string, string[]>;
  bookmarks: Bookmark[];
  removed: Record<string, number>;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const at = (v: unknown): number => (isObj(v) && typeof v.at === 'number' ? v.at : 0);

/** Le o arquivo remoto com tolerancia: o que nao tem o formato esperado fica de fora. */
export function asPayload(raw: unknown): SyncPayload | null {
  if (!isObj(raw) || raw.version !== 1) return null;
  const rec = (v: unknown) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => isObj(x))) : {});
  return {
    version: 1,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
    favorites: rec(raw.favorites) as SyncPayload['favorites'],
    progress: rec(raw.progress) as SyncPayload['progress'],
    read: isObj(raw.read)
      ? Object.fromEntries(Object.entries(raw.read).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, (v as unknown[]).filter((x) => typeof x === 'string') as string[]]))
      : {},
    bookmarks: Array.isArray(raw.bookmarks) ? (raw.bookmarks.filter(isObj) as unknown as Bookmark[]) : [],
    removed: isObj(raw.removed) ? (Object.fromEntries(Object.entries(raw.removed).filter(([, v]) => typeof v === 'number')) as Record<string, number>) : {},
  };
}

export function localPayload(now = Date.now()): SyncPayload {
  return {
    version: 1,
    updatedAt: now,
    favorites: store.favorites,
    progress: store.progress,
    read: store.read,
    bookmarks: store.bookmarks,
    removed: store.removed,
  };
}

/** Troca o estado local pelo resultado de uma juncao (sincronizacao ou espelho em disco). */
export function adoptPayload(p: SyncPayload): void {
  store.favorites = p.favorites;
  store.progress = p.progress;
  store.read = p.read;
  store.bookmarks = p.bookmarks;
  store.removed = p.removed;
  resetReadCache();
}

/** Junta duas maquinas: o mais recente vence por item; remocao vence quem e' mais antigo que ela. */
export function mergePayloads(a: SyncPayload, b: SyncPayload, now = Date.now()): SyncPayload {
  const removed: Record<string, number> = { ...a.removed };
  for (const [k, t] of Object.entries(b.removed)) removed[k] = Math.max(removed[k] ?? 0, t);

  const newer = <T>(x: Record<string, T>, y: Record<string, T>): Record<string, T> => {
    const out: Record<string, T> = { ...x };
    for (const [k, v] of Object.entries(y)) if (!out[k] || at(v) > at(out[k])) out[k] = v;
    return out;
  };

  const dropRemoved = <T>(map: Record<string, T>, kind: 'fav' | 'prog'): Record<string, T> =>
    Object.fromEntries(Object.entries(map).filter(([k, v]) => (removed[`${kind}:${k}`] ?? -1) < at(v)));
  const favorites = dropRemoved(newer(a.favorites, b.favorites), 'fav');
  const progress = dropRemoved(newer(a.progress, b.progress), 'prog');

  const read: Record<string, string[]> = {};
  const unread = (k: string, id: string): boolean => (removed[`unread:${k}:${id}`] ?? 0) > (removed[`reread:${k}:${id}`] ?? 0);
  for (const src of [a.read, b.read]) {
    for (const [k, ids] of Object.entries(src)) read[k] = [...new Set([...(read[k] ?? []), ...ids])].filter((id) => !unread(k, id));
  }

  const marks = new Map<string, Bookmark>();
  for (const m of [...a.bookmarks, ...b.bookmarks]) {
    const k = bookmarkKey(m);
    const cur = marks.get(k);
    if (!cur || at(m) > at(cur)) marks.set(k, m);
  }
  const bookmarks = [...marks.values()]
    .filter((m) => (removed[bookmarkKey(m)] ?? -1) < at(m))
    .sort((x, y) => at(y) - at(x))
    .slice(0, 200);

  // lapide com mais de 180 dias ja' passou por todas as maquinas
  const horizon = now - 180 * 24 * 60 * 60 * 1000;
  for (const [k, t] of Object.entries(removed)) if (t < horizon) delete removed[k];

  return { version: 1, updatedAt: now, favorites, progress, read, bookmarks, removed };
}

let running: Promise<SyncResult> | null = null;

export type SyncResult = { ok: true; changed: boolean } | { ok: false; error: string };

/** Puxa o arquivo, junta com o local, grava nos dois lados. Uma rodada por vez. */
export function syncNow(): Promise<SyncResult> {
  running ??= (async (): Promise<SyncResult> => {
    try {
      // desligada: `/api/sync` responde 409, e o navegador anotava um erro no console a cada boot
      if (!(await getSyncConfig()).enabled) return { ok: false, error: 'sincronização desligada' };
      const res = await fetch(api('/api/sync'));
      const body = (await res.json().catch(() => ({}))) as { data?: unknown; error?: string };
      if (!res.ok) return { ok: false, error: body.error ?? `HTTP ${res.status}` };
      const before = JSON.stringify(localPayload(0));
      const remote = asPayload(body.data);
      const merged = remote ? mergePayloads(localPayload(), remote) : localPayload();
      adoptPayload(merged);
      const changed = JSON.stringify(localPayload(0)) !== before;
      if (changed) persist();
      const put = await fetch(api('/api/sync'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: merged }) });
      if (!put.ok) return { ok: false, error: ((await put.json().catch(() => ({}))) as { error?: string }).error ?? `HTTP ${put.status}` };
      return { ok: true, changed };
    } catch (err) {
      return { ok: false, error: (err as Error).message };
    } finally {
      running = null;
    }
  })();
  return running;
}

export async function getSyncConfig(): Promise<{ dir: string; enabled: boolean }> {
  const res = await fetch(api('/api/sync/config'));
  return (await res.json()) as { dir: string; enabled: boolean };
}

export async function setSyncConfig(dir: string): Promise<{ dir: string; enabled: boolean }> {
  const res = await fetch(api('/api/sync/config'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir }) });
  const body = (await res.json()) as { dir: string; enabled: boolean; error?: string };
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body;
}
