import { afterAll, beforeEach, describe, expect, test } from 'bun:test';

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
(globalThis as { window?: Window }).window = globalThis as unknown as Window;
(globalThis as { document?: Pick<Document, 'addEventListener'> }).document = {
  addEventListener: () => {},
};

const { exportStore, getProgress, importStore, progressPercent, saveProgress, store } = await import('../src/client/state.ts');

describe('progresso de leitura', () => {
  beforeEach(() => {
    store.progress = {};
  });
  afterAll(() => {
    store.progress = {};
  });

  test('calcula a porcentagem da página atual e limita nas bordas', () => {
    expect(progressPercent(0, 1)).toBe(100);
    expect(progressPercent(0, 10)).toBe(10);
    expect(progressPercent(1, 3)).toBe(67);
    expect(progressPercent(9, 10)).toBe(100);
    // página fora do intervalo não passa de 100 nem de 1%
    expect(progressPercent(99, 10)).toBe(100);
    expect(progressPercent(-5, 10)).toBe(10);
    expect(progressPercent(Number.NaN, 4)).toBe(25);
  });

  test('sem total conhecido não inventa porcentagem', () => {
    expect(progressPercent(3, undefined)).toBeNull();
    expect(progressPercent(3, 0)).toBeNull();
    expect(progressPercent(3, -1)).toBeNull();
    expect(progressPercent(3, Number.NaN)).toBeNull();
  });

  test('total de páginas é salvo, exportado e restaurado no backup', () => {
    saveProgress({ provider: 'local', seriesId: 's1', chapterId: 'c1', chapterLabel: 'Cap. 1', page: 4, title: 'Obra', pages: 12 });
    expect(getProgress('local', 's1')?.pages).toBe(12);

    const backup = exportStore();
    store.progress = {};
    expect(importStore(backup)).toEqual({ ok: true });
    expect(getProgress('local', 's1')).toMatchObject({ page: 4, pages: 12 });
    expect(progressPercent(getProgress('local', 's1')!.page, getProgress('local', 's1')!.pages)).toBe(42);
  });

  test('progresso antigo sem pages continua válido e cai no fallback', () => {
    saveProgress({ provider: 'local', seriesId: 's2', chapterId: 'c1', chapterLabel: 'Cap. 1', page: 2, title: 'Antiga' });
    const saved = getProgress('local', 's2')!;
    expect(saved.pages).toBeUndefined();
    expect(progressPercent(saved.page, saved.pages)).toBeNull();
  });
});
