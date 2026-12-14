import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/server/config.ts';
import { resetImageCache } from '../src/server/image-cache.ts';
import server from '../src/server/index.ts';
import { clearStorage, dirBytes, isStorageArea, storageUsage } from '../src/server/storage.ts';

const dir = await mkdtemp(join(tmpdir(), 'manga-lens-storage-'));
config.cacheDir = dir;
afterAll(() => rm(dir, { recursive: true, force: true }));

const HASH = 'a'.repeat(40);
const bytesOf = async (area: string): Promise<number> => (await storageUsage()).find((a) => a.area === area)!.bytes;

beforeEach(async () => {
  await rm(dir, { recursive: true, force: true });
  resetImageCache();
  for (const d of ['img', 'books', 'opds', 'models', 'tessdata', 'series-memory']) await mkdir(join(dir, d), { recursive: true });
  await writeFile(join(dir, 'img', `${'b'.repeat(40)}.jpg`), new Uint8Array(1000));
  await writeFile(join(dir, 'books', '1.epub'), new Uint8Array(300));
  await writeFile(join(dir, 'opds', 'x.epub'), new Uint8Array(200));
  await writeFile(join(dir, 'tessdata', 'eng.traineddata'), new Uint8Array(50));
  await writeFile(join(dir, `${HASH}.json`), '{"at":1}');
  await writeFile(join(dir, 'series-memory', 'g.json'), '{"glossary":[]}');
  await writeFile(join(dir, 'ai-config.json'), '{}');
});

describe('armazenamento', () => {
  test('mede cada area e nao conta a memoria das obras', async () => {
    expect(await bytesOf('images')).toBe(1000);
    expect(await bytesOf('books')).toBe(500);
    expect(await bytesOf('models')).toBe(50);
    expect(await bytesOf('translations')).toBe(8);
  });

  test('limpar uma area nao encosta em glossario, configuracao nem nas outras areas', async () => {
    await clearStorage('books');
    expect(await bytesOf('books')).toBe(0);
    expect(await bytesOf('images')).toBe(1000);
    expect(existsSync(join(dir, 'series-memory', 'g.json'))).toBe(true);
    expect(existsSync(join(dir, 'ai-config.json'))).toBe(true);
  });

  test('limpar traducoes apaga so os arquivos do cache, nao ai-config.json', async () => {
    await clearStorage('translations');
    expect(await bytesOf('translations')).toBe(0);
    expect(existsSync(join(dir, 'ai-config.json'))).toBe(true);
  });

  test('limpar imagens zera o indice em memoria', async () => {
    await clearStorage('images');
    expect(await bytesOf('images')).toBe(0);
  });

  test('link simbolico nao entra na soma', async () => {
    await symlink(tmpdir(), join(dir, 'books', 'fora'));
    expect(await dirBytes(join(dir, 'books'))).toBe(300);
  });

  test('so aceita nomes da lista fixa, nunca caminho', async () => {
    expect(isStorageArea('images')).toBe(true);
    for (const bad of ['../etc', 'series-memory', '', undefined, 3]) expect(isStorageArea(bad)).toBe(false);
    const res = await server.fetch(new Request('http://localhost/api/storage/clear', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ area: '../x' }) }));
    expect(res.status).toBe(400);
    const ok = await server.fetch(new Request('http://localhost/api/storage'));
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { areas: unknown[] }).areas).toHaveLength(4);
  });
});
