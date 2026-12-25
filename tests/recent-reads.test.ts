import { beforeEach, expect, test } from 'bun:test';

// state.ts le o localStorage no import: os globais vem antes
(globalThis as { localStorage?: Pick<Storage, 'getItem' | 'setItem'> }).localStorage ??= { getItem: () => null, setItem: () => undefined };
(globalThis as { window?: Window }).window ??= globalThis as unknown as Window;
(globalThis as { document?: Pick<Document, 'addEventListener'> }).document ??= { addEventListener: () => {} };

const { recentReads, saveProgress, store } = await import('../src/client/state.ts');

beforeEach(() => {
  store.progress = {};
});

const read = (seriesId: string, title: string): void =>
  saveProgress({ provider: 'local', seriesId, chapterId: `${seriesId}-1`, chapterLabel: 'Cap. 1', page: 0, title });
const titles = (): string[] => recentReads().map((p) => p.title).sort();

test('continuar lendo: titulos japoneses com o mesmo numero sao obras diferentes', () => {
  read('a', '月の庭 1');
  read('b', '海の声 1');
  expect(titles()).toEqual(['月の庭 1', '海の声 1'].sort());
});

test('continuar lendo: a mesma obra com outra pontuacao segue aparecendo uma vez', () => {
  read('a', 'Coração: Valente');
  read('b', 'CORACAO VALENTE!');
  read('c', '星の図書館 序章');
  read('d', '星の図書館・序章');
  expect(recentReads()).toHaveLength(2);
});
