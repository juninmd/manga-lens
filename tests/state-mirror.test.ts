import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const memory = new Map<string, string>();
(globalThis as { localStorage?: Storage }).localStorage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
  key: () => null,
  get length() {
    return memory.size;
  },
} as Storage;
(globalThis as { window?: Window }).window ??= globalThis as unknown as Window;
(globalThis as { document?: Pick<Document, 'addEventListener'> }).document ??= { addEventListener: () => {} };

const { config } = await import('../src/server/config.ts');
const prevDir = config.cacheDir;
const dir = await mkdtemp(join(tmpdir(), 'manga-lens-mirror-'));
config.cacheDir = dir;
afterAll(async () => {
  config.cacheDir = prevDir;
  await rm(dir, { recursive: true, force: true });
});

const { default: server } = await import('../src/server/index.ts');
const { store, exportStore, importStore, isChapterRead, markChapterRead, saveProgress, toggleFavorite } = await import('../src/client/state.ts');
const { applyMirror, mirrorBody } = await import('../src/client/state-mirror.ts');

const req = (path: string, init?: RequestInit) => server.fetch(new Request(`http://127.0.0.1${path}`, init));

describe('espelho do estado em disco (servidor)', () => {
  test('sem arquivo devolve null', async () => {
    expect(await (await req('/api/state')).json()).toEqual({ data: null });
  });

  test('grava e le de volta', async () => {
    const res = await req('/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { version: 1, x: 1 } }) });
    expect(res.status).toBe(200);
    expect(JSON.parse(await readFile(join(dir, 'state.json'), 'utf-8'))).toEqual({ version: 1, x: 1 });
    expect(await (await req('/api/state')).json()).toEqual({ data: { version: 1, x: 1 } });
  });

  test('recusa corpo sem objeto e POST de outro site', async () => {
    const bad = await req('/api/state', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: [1] }) });
    expect(bad.status).toBe(400);
    const csrf = await req('/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', Origin: 'https://evil.example' },
      body: JSON.stringify({ data: {} }),
    });
    expect(csrf.status).toBe(403);
  });
});

describe('espelho do estado em disco (cliente)', () => {
  const mirror = {
    version: 1,
    updatedAt: 1,
    favorites: { 'p:s1': { provider: 'p', id: 's1', title: 'Obra', at: 10 } },
    progress: {},
    read: { 'p:s1': ['c1', 'c2'] },
    bookmarks: [],
    removed: {},
    settings: { targetLang: 'es', chaveDesconhecida: true },
  };

  test('localStorage vazio: favoritos, lidos e preferencias voltam do disco', () => {
    // o cache de "lido" ja' consultado antes tem de ser descartado na troca
    expect(isChapterRead('p', 's1', 'c1')).toBe(false);
    const res = applyMirror(mirror);
    expect(res).toEqual({ changed: true, restored: true });
    expect(store.favorites['p:s1']?.title).toBe('Obra');
    expect(isChapterRead('p', 's1', 'c2')).toBe(true);
    expect(store.settings.targetLang).toBe('es');
    expect('chaveDesconhecida' in store.settings).toBe(false);
  });

  test('aplicar de novo o mesmo espelho nao muda nada nem avisa', () => {
    expect(applyMirror(mirror)).toEqual({ changed: false, restored: false });
  });

  test('espelho invalido e ignorado', () => {
    expect(applyMirror({ version: 2 })).toEqual({ changed: false, restored: false });
    expect(applyMirror(null)).toEqual({ changed: false, restored: false });
  });

  test('o corpo enviado leva o estado e as preferencias', () => {
    const body = JSON.parse(mirrorBody(5)) as { data: Record<string, unknown> };
    expect(body.data.version).toBe(1);
    expect(body.data.favorites).toHaveProperty('p:s1');
    expect((body.data.settings as { targetLang: string }).targetLang).toBe('es');
  });

  test('desmarcar "lido" nao e desfeito pelo espelho antigo; marcar de novo volta a valer', () => {
    markChapterRead('p', 's1', 'c1');
    const old = JSON.parse(mirrorBody()).data;
    markChapterRead('p', 's1', 'c1', false);
    applyMirror(old);
    expect(isChapterRead('p', 's1', 'c1')).toBe(false);
    const unread = JSON.parse(mirrorBody()).data;
    markChapterRead('p', 's1', 'c1');
    applyMirror(unread);
    expect(isChapterRead('p', 's1', 'c1')).toBe(true);
  });

  test('backup importado vence o espelho que ainda guarda o estado antigo', () => {
    const read = (page: number, chapterId: string) => saveProgress({ provider: 'p', seriesId: 's1', chapterId, chapterLabel: chapterId, title: 'Obra', page });
    read(2, 'c1');
    const backup = exportStore();
    read(7, 'c9');
    toggleFavorite({ provider: 'p', id: 's1', title: 'Obra' });
    toggleFavorite({ provider: 'p', id: 'depois', title: 'Depois do backup' });
    markChapterRead('p', 's1', 'c9');
    const old = JSON.parse(mirrorBody()).data;

    expect(importStore(backup)).toEqual({ ok: true });
    applyMirror(old);
    expect(store.progress['p:s1']).toMatchObject({ chapterId: 'c1', page: 2 });
    expect(Object.keys(store.favorites)).toEqual(['p:s1']);
    expect(isChapterRead('p', 's1', 'c9')).toBe(false);
    expect(isChapterRead('p', 's1', 'c2')).toBe(true);
  });
});
