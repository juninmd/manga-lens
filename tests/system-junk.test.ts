import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/server/config.ts';
import { comicInfoOf, encodePath, local } from '../src/server/providers/local.ts';
import { isSystemJunk } from '../src/server/system-junk.ts';
import { buildStoredZip } from '../src/server/zip-write.ts';
import server from '../src/server/index.ts';

const box = await mkdtemp(join(tmpdir(), 'manga-lens-junk-'));
const root = join(box, 'biblioteca');
const savedRoots = [...config.localRoots];

const jpg = new Uint8Array([0xff, 0xd8, 0xff, 1]);
/** cabecalho AppleDouble: o que o macOS grava em `._nome` */
const appleDouble = new Uint8Array([0x00, 0x05, 0x16, 0x07]);
const text = (s: string): Uint8Array => new TextEncoder().encode(s);

beforeAll(async () => {
  // como o Finder compacta: a copia `._` de cada arquivo numa pasta paralela
  const mac = buildStoredZip([
    { name: '__MACOSX/Volume/._001.jpg', data: appleDouble },
    { name: '__MACOSX/Volume/._ComicInfo.xml', data: appleDouble },
    { name: '__MACOSX/ComicInfo.xml', data: appleDouble },
    { name: 'Volume/001.jpg', data: jpg },
    { name: 'Volume/002.jpg', data: jpg },
    { name: 'Volume/ComicInfo.xml', data: text('<ComicInfo><Series>Obra</Series></ComicInfo>') },
  ]);
  await mkdir(root, { recursive: true });
  await writeFile(join(root, 'Do Mac.cbz'), mac);
  await writeFile(join(root, '._Do Mac.cbz'), appleDouble);
  await mkdir(join(root, '@eaDir'));
  await mkdir(join(root, '.hack', '@eaDir'), { recursive: true });
  await writeFile(join(root, '.hack', '001.jpg'), jpg);
  await writeFile(join(root, '.hack', '._001.jpg'), appleDouble);
  config.localRoots.splice(0, config.localRoots.length, root);
});

afterAll(async () => {
  config.localRoots.splice(0, config.localRoots.length, ...savedRoots);
  await rm(box, { recursive: true, force: true });
});

test.each([
  ['__MACOSX/a/._001.jpg', true],
  ['a\\__MACOSX\\001.jpg', true],
  ['cap/._001.jpg', true],
  ['@eaDir', true],
  ['.hack', false],
  ['.hack/001.jpg', false],
  ['cap/001._final.jpg', false],
  ['MACOSX/001.jpg', false],
])('%s e lixo do sistema? %p', (name, junk) => {
  expect(isSystemJunk(name)).toBe(junk);
});

describe('CBZ compactado no macOS', () => {
  const id = encodePath(join(root, 'Do Mac.cbz'));

  test('so as paginas de verdade contam', async () => {
    expect(await local.pages!(id)).toHaveLength(2);
  });

  test('a capa e a primeira pagina, nao o arquivo de atributos', async () => {
    const res = await server.fetch(new Request(`http://127.0.0.1/api/local/page?c=${id}&i=0`, { headers: { host: '127.0.0.1' } }));
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(jpg);
  });

  test('o ComicInfo lido e o da obra', async () => {
    expect((await comicInfoOf(join(root, 'Do Mac.cbz')))?.series).toBe('Obra');
  });
});

test('a copia ._ e a pasta de miniaturas nao viram obra nem capitulo', async () => {
  const { items } = await local.search({ limit: 10 });
  expect(items.map((c) => c.title)).toEqual(['.hack', 'Do Mac']);
  const hack = await local.series(encodePath(join(root, '.hack')));
  expect(hack.chapters).toHaveLength(1);
  expect(hack.chapters[0]?.pages).toBe(1);
});
