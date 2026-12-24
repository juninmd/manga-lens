import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/server/config.ts';
import { searchAll } from '../src/server/providers/index.ts';
import { chapterNumber, encodePath, local } from '../src/server/providers/local.ts';
import { buildStoredZip } from '../src/server/zip-write.ts';
import server from '../src/server/index.ts';

const box = await mkdtemp(join(tmpdir(), 'manga-lens-search-'));
const root = join(box, 'biblioteca');
const savedRoots = [...config.localRoots];

const cbz = (comicInfo?: string): Uint8Array =>
  buildStoredZip([
    { name: '001.jpg', data: new Uint8Array([0xff, 0xd8, 0xff]) },
    ...(comicInfo ? [{ name: 'ComicInfo.xml', data: new TextEncoder().encode(comicInfo) }] : []),
  ]);

beforeAll(async () => {
  await mkdir(join(root, 'Coração Valente'), { recursive: true });
  await writeFile(join(root, 'Coração Valente', 'Vol 1 Cap 01.cbz'), cbz());
  await writeFile(join(root, 'Coração Valente', 'Vol 1 Cap 02.cbz'), cbz());
  await writeFile(join(root, 'Comic Americano.cbz'), cbz('<ComicInfo><Series>Heroi</Series><Manga>No</Manga></ComicInfo>'));
  await writeFile(
    join(root, 'pg1234.fb2'),
    '<?xml version="1.0"?><FictionBook><description><title-info><book-title>Memórias Póstumas</book-title></title-info></description><body><section><p>Texto.</p></section></body></FictionBook>',
  );
  config.localRoots.splice(0, config.localRoots.length, root);
});

afterAll(async () => {
  config.localRoots.splice(0, config.localRoots.length, ...savedRoots);
  await rm(box, { recursive: true, force: true });
});

const titles = async (f: Parameters<typeof local.search>[0]): Promise<string[]> => (await local.search(f)).items.map((c) => c.title);

describe('busca na biblioteca local', () => {
  test.each(['coracao', 'Coração', '  CORAÇÃO  '])('acento, caixa e espacos nao importam: %p', async (q) => {
    expect(await titles({ q })).toEqual(['Coração Valente']);
  });

  test('acha o livro pelo titulo de dentro do arquivo, nao so pelo nome', async () => {
    expect(await titles({ q: 'memorias' })).toEqual(['Memórias Póstumas']);
    expect(await titles({ q: 'pg1234' })).toEqual(['Memórias Póstumas']);
  });

  test('ComicInfo com Manga=No vai para a aba HQ, com o titulo do arquivo', async () => {
    expect(await titles({ contentType: 'hq' })).toEqual(['Comic Americano']);
    expect(await titles({ contentType: 'manga' })).toEqual(['Coração Valente']);
  });

  test('hasMore diz se existe pagina seguinte', async () => {
    expect((await searchAll(['local'], { limit: 2, page: 1 })).hasMore).toBe(true);
    expect((await searchAll(['local'], { limit: 2, page: 2 })).hasMore).toBe(false);
    expect((await searchAll(['local'], { limit: 3, page: 1 })).hasMore).toBe(false);
  });
});

describe('numero do capitulo', () => {
  test.each([
    ['Vol 1 Cap 02', '02'],
    ['Vol. 3 Ch. 12.5', '12.5'],
    ['Volume 2 Capítulo 7', '7'],
    ['v02 c015', '015'],
    ['Obra v3 021', '021'],
    ['Capitulo 01', '01'],
    ['012', '012'],
    ['Vol 4', '4'],
    ['Extra', undefined],
  ])('%p -> %p', (name, number) => {
    expect(chapterNumber(name)).toBe(number as string);
  });
});

describe('capitulos em pastas com ponto no nome', () => {
  test('o nome inteiro vale: numero certo, titulo completo e 10.5 depois do 10', async () => {
    const dir = join(box, 'pontos', 'Obra');
    const folders = ['Cap. 01', 'Cap. 2', 'Cap. 10', 'Cap. 10.5', 'Vol. 2 Cap. 11 - Fim'];
    for (const f of folders) {
      await mkdir(join(dir, f), { recursive: true });
      await writeFile(join(dir, f, '001.jpg'), 'x');
    }
    await writeFile(join(dir, 'Cap. 03.cbz'), cbz());
    config.localRoots.push(join(box, 'pontos'));
    try {
      const { chapters } = await local.series(encodePath(dir));
      expect(chapters.map((c) => [c.number, c.title])).toEqual([
        ['01', 'Cap. 01'],
        ['2', 'Cap. 2'],
        ['03', 'Cap. 03'],
        ['10', 'Cap. 10'],
        ['10.5', 'Cap. 10.5'],
        ['11', 'Vol. 2 Cap. 11 - Fim'],
      ]);
    } finally {
      config.localRoots.pop();
    }
  });
});

describe('arquivo que saiu da biblioteca', () => {
  test.each(['/api/series?provider=local&id=', '/api/pages?provider=local&chapter=', '/api/local/page?i=0&c='])('%s responde 404 sem mostrar o caminho', async (path) => {
    const res = await server.fetch(new Request(`http://127.0.0.1${path}${encodePath(join(root, 'sumiu.cbz'))}`));
    expect(res.status).toBe(404);
    expect(await res.text()).not.toMatch(/ENOENT|sumiu|biblioteca\//);
  });
});
