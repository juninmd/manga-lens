import { mkdir, readdir, rename, stat, unlink, utimes } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { config } from './config.ts';

/**
 * Cache em disco das imagens das fontes online (`/api/img` e download de CBZ).
 * Reabrir um capitulo deixa de bater no CDN da fonte: fica instantaneo e
 * nao gasta rate limit. O teto e' em bytes (`IMAGE_CACHE_MB`); quando passa,
 * sai a imagem lida ha mais tempo (mtime e' renovado a cada leitura).
 */

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'avif',
  'image/bmp': 'bmp',
};
const TYPE: Record<string, string> = Object.fromEntries(Object.entries(EXT).map(([t, e]) => [e, t]));
const FILE = /^([0-9a-f]{40})\.([a-z]+)$/;

interface Entry {
  ext: string;
  size: number;
  at: number;
}

let index: Promise<Map<string, Entry>> | null = null;
let total = 0;

export const imageCacheDir = (): string => join(config.cacheDir, 'img');
const hashOf = (key: string): string => createHash('sha1').update(key).digest('hex');
const pathOf = (hash: string, ext: string): string => join(imageCacheDir(), `${hash}.${ext}`);
const maxBytes = (): number => config.imageCacheMb * 1024 * 1024;

/** Le a pasta uma vez e guarda o indice em memoria (tamanho + ultimo uso). */
function loadIndex(): Promise<Map<string, Entry>> {
  index ??= (async () => {
    const map = new Map<string, Entry>();
    total = 0;
    await mkdir(imageCacheDir(), { recursive: true });
    for (const name of await readdir(imageCacheDir()).catch(() => [] as string[])) {
      const m = FILE.exec(name);
      if (!m || !TYPE[m[2]!]) continue;
      const st = await stat(join(imageCacheDir(), name)).catch(() => null);
      if (!st) continue;
      map.set(m[1]!, { ext: m[2]!, size: st.size, at: st.mtimeMs });
      total += st.size;
    }
    return map;
  })();
  return index;
}

/** Esquece o indice em memoria (teste: troca de pasta ou processo "reiniciado"). */
export function resetImageCache(): void {
  index = null;
  total = 0;
}

/** Bytes ocupados hoje pelo cache de imagens. */
export async function imageCacheBytes(): Promise<number> {
  await loadIndex();
  return total;
}

export async function getCachedImage(key: string): Promise<{ data: Uint8Array<ArrayBuffer>; type: string } | undefined> {
  if (maxBytes() <= 0) return undefined;
  const map = await loadIndex();
  const hash = hashOf(key);
  const entry = map.get(hash);
  if (!entry) return undefined;
  const path = pathOf(hash, entry.ext);
  try {
    const data = new Uint8Array(await Bun.file(path).arrayBuffer());
    entry.at = Date.now();
    const now = new Date(entry.at);
    void utimes(path, now, now).catch(() => undefined);
    return { data, type: TYPE[entry.ext]! };
  } catch {
    // apagado por fora: esquece e busca de novo
    map.delete(hash);
    total -= entry.size;
    return undefined;
  }
}

export async function putCachedImage(key: string, data: Uint8Array, type: string): Promise<void> {
  const ext = EXT[type.split(';')[0]!.trim().toLowerCase()];
  if (!ext || maxBytes() <= 0 || data.length > maxBytes()) return;
  const map = await loadIndex();
  const hash = hashOf(key);
  const path = pathOf(hash, ext);
  const tmp = `${path}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    await Bun.write(tmp, data);
    await rename(tmp, path);
  } catch {
    await unlink(tmp).catch(() => undefined);
    return;
  }
  const old = map.get(hash);
  if (old) {
    total -= old.size;
    if (old.ext !== ext) await unlink(pathOf(hash, old.ext)).catch(() => undefined);
  }
  map.set(hash, { ext, size: data.length, at: Date.now() });
  total += data.length;
  if (total > maxBytes()) await evict(map);
}

/** Tira as menos usadas ate o cache ficar em 90% do teto (folga para nao expurgar a cada imagem). */
async function evict(map: Map<string, Entry>): Promise<void> {
  const target = maxBytes() * 0.9;
  const oldest = [...map.entries()].sort((a, b) => a[1].at - b[1].at);
  for (const [hash, entry] of oldest) {
    if (total <= target) break;
    map.delete(hash);
    total -= entry.size;
    await unlink(pathOf(hash, entry.ext)).catch(() => undefined);
  }
}
