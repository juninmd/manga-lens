import { stat } from 'node:fs/promises';

/**
 * Cache do que se le de um arquivo, com carimbo de mtime e tamanho: arquivo
 * trocado no disco e' relido. `max` limita as entradas (a mais antiga sai).
 */
export function stampedCache<T>(max: number): (path: string, load: () => Promise<T>) => Promise<T> {
  const entries = new Map<string, { mtimeMs: number; size: number; value: T }>();
  return async (path, load) => {
    const { mtimeMs, size } = await stat(path);
    const hit = entries.get(path);
    if (hit && hit.mtimeMs === mtimeMs && hit.size === size) return hit.value;
    const value = await load();
    entries.delete(path);
    entries.set(path, { mtimeMs, size, value });
    while (entries.size > max) entries.delete(entries.keys().next().value as string);
    return value;
  };
}
