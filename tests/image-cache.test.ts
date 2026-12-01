import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/server/config.ts';
import {
  getCachedImage,
  imageCacheBytes,
  imageCacheDir,
  putCachedImage,
  resetImageCache,
} from '../src/server/image-cache.ts';
import server from '../src/server/index.ts';
import { signUrl } from '../src/server/sign.ts';

const prev = { dir: config.cacheDir, mb: config.imageCacheMb };
const realFetch = globalThis.fetch;
let dir = '';

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'manga-lens-img-'));
  config.cacheDir = dir;
  config.imageCacheMb = 1;
  resetImageCache();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});
afterAll(async () => {
  config.cacheDir = prev.dir;
  config.imageCacheMb = prev.mb;
  resetImageCache();
  await rm(dir, { recursive: true, force: true });
});

const bytes = (n: number, fill = 1): Uint8Array<ArrayBuffer> => new Uint8Array(n).fill(fill);

describe('cache de imagens em disco', () => {
  test('grava e le de volta com o content-type', async () => {
    await putCachedImage('https://cdn.example/a.png', bytes(10, 7), 'image/png');
    const hit = await getCachedImage('https://cdn.example/a.png');
    expect(hit?.type).toBe('image/png');
    expect([...hit!.data]).toEqual([...bytes(10, 7)]);
  });

  test('sobrevive ao processo reiniciado (indice relido do disco)', async () => {
    await putCachedImage('https://cdn.example/b.jpg', bytes(5), 'image/jpeg; charset=binary');
    resetImageCache();
    expect((await getCachedImage('https://cdn.example/b.jpg'))?.type).toBe('image/jpeg');
  });

  test('tipo que nao e imagem conhecida nao vai para o disco', async () => {
    await putCachedImage('https://cdn.example/x.svg', bytes(5), 'image/svg+xml');
    expect(await getCachedImage('https://cdn.example/x.svg')).toBeUndefined();
  });

  test('passou do teto: a menos usada sai primeiro', async () => {
    const half = 450 * 1024;
    await putCachedImage('https://cdn.example/velha.webp', bytes(half), 'image/webp');
    await Bun.sleep(5);
    await putCachedImage('https://cdn.example/media.webp', bytes(half), 'image/webp');
    await Bun.sleep(5);
    // ler a velha renova o uso dela: quem sai e' a "media"
    await getCachedImage('https://cdn.example/velha.webp');
    await Bun.sleep(5);
    await putCachedImage('https://cdn.example/nova.webp', bytes(half), 'image/webp');
    expect(await getCachedImage('https://cdn.example/media.webp')).toBeUndefined();
    expect(await getCachedImage('https://cdn.example/velha.webp')).toBeDefined();
    expect(await getCachedImage('https://cdn.example/nova.webp')).toBeDefined();
    expect(await imageCacheBytes()).toBeLessThanOrEqual(1024 * 1024);
    expect((await readdir(imageCacheDir())).filter((f) => f.endsWith('.tmp'))).toEqual([]);
  });

  test('/api/img busca a fonte uma vez e serve a segunda do disco', async () => {
    let calls = 0;
    globalThis.fetch = (() => {
      calls++;
      return Promise.resolve(new Response(bytes(32, 3), { headers: { 'content-type': 'image/png' } }));
    }) as unknown as typeof fetch;
    const signed = new URL(signUrl('https://uploads.mangadex.org/data/x/1.png'), 'http://127.0.0.1');
    const get = async (): Promise<Response> => server.fetch(new Request(`http://127.0.0.1${signed.pathname}${signed.search}`));
    const first = await get();
    expect(first.status).toBe(200);
    expect(first.headers.get('content-type')).toBe('image/png');
    const second = await get();
    expect(second.status).toBe(200);
    expect(new Uint8Array(await second.arrayBuffer()).length).toBe(32);
    expect(calls).toBe(1);
  });
});
