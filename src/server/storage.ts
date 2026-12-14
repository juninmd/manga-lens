import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { clearMemCache, purgeDisk } from './cache.ts';
import { config } from './config.ts';
import { imageCacheBytes, resetImageCache } from './image-cache.ts';

/**
 * Areas de `CACHE_DIR` que o app recria sozinho e que o usuario pode esvaziar.
 * Memoria das obras, backup do estado e configuracoes ficam de fora: sao dados de quem le.
 */
export const STORAGE_AREAS = {
  images: { label: 'Imagens das fontes', hint: 'Páginas e capas já vistas; baixam de novo ao abrir.' },
  translations: { label: 'Traduções em cache', hint: 'Páginas já traduzidas; voltam a ser traduzidas (e a gastar IA) ao reabrir.' },
  books: { label: 'Livros baixados', hint: 'EPUBs do Gutenberg e do OPDS; baixam de novo ao abrir.' },
  models: { label: 'Modelos e idiomas do OCR', hint: 'Detector de balões e dados do Tesseract; baixam de novo no próximo uso.' },
} as const;

export type StorageArea = keyof typeof STORAGE_AREAS;
export const isStorageArea = (v: unknown): v is StorageArea => typeof v === 'string' && Object.hasOwn(STORAGE_AREAS, v);

export interface StorageUsage {
  area: StorageArea;
  label: string;
  hint: string;
  bytes: number;
}

const DIRS: Record<Exclude<StorageArea, 'images' | 'translations'>, string[]> = {
  books: ['books', 'opds'],
  models: ['models', 'tessdata'],
};
const CACHE_FILE = /^[0-9a-f]{40}\.json$/;

/** Soma recursiva sem seguir link simbolico: o app so' conta o que ele mesmo gravou. */
export async function dirBytes(dir: string): Promise<number> {
  let sum = 0;
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) sum += await dirBytes(path);
    else if (entry.isFile()) sum += await stat(path).then((s) => s.size, () => 0);
  }
  return sum;
}

async function translationBytes(): Promise<number> {
  let sum = 0;
  for (const name of await readdir(config.cacheDir).catch(() => [] as string[])) {
    if (CACHE_FILE.test(name)) sum += await stat(join(config.cacheDir, name)).then((s) => s.size, () => 0);
  }
  return sum;
}

async function bytesOf(area: StorageArea): Promise<number> {
  if (area === 'images') return imageCacheBytes();
  if (area === 'translations') return translationBytes();
  let sum = 0;
  for (const d of DIRS[area]) sum += await dirBytes(join(config.cacheDir, d));
  return sum;
}

export async function storageUsage(): Promise<StorageUsage[]> {
  const areas = Object.keys(STORAGE_AREAS) as StorageArea[];
  const sizes = await Promise.all(areas.map(bytesOf));
  return areas.map((area, i) => ({ area, ...STORAGE_AREAS[area], bytes: sizes[i]! }));
}

/** Esvazia uma area. O nome vem da lista fixa: nenhum caminho do cliente chega ao disco. */
export async function clearStorage(area: StorageArea): Promise<void> {
  if (area === 'images') {
    await rm(join(config.cacheDir, 'img'), { recursive: true, force: true });
    resetImageCache();
  } else if (area === 'translations') {
    clearMemCache();
    await purgeDisk(-1);
  } else {
    for (const d of DIRS[area]) await rm(join(config.cacheDir, d), { recursive: true, force: true });
  }
}
