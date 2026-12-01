import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.ts';

/**
 * Espelho em disco do estado do app (favoritos, progresso, lidos, marcadores,
 * preferencias). O `localStorage` continua sendo a copia rapida do cliente, mas
 * tem teto de ~5 MB e some com "limpar dados do site": este arquivo, na pasta
 * de cache do servidor, e' a rede de seguranca.
 */
export const MIRROR_FILE = 'state.json';
/** Bem acima do teto do localStorage: o espelho tem de caber o que ele nao cabe. */
export const MAX_MIRROR_BYTES = 20 * 1024 * 1024;

export class MirrorError extends Error {}

const pathOf = (): string => join(config.cacheDir, MIRROR_FILE);

/** Conteudo do espelho, ou `null` se ainda nao existe ou esta' ilegivel. */
export function readMirror(): unknown {
  const path = pathOf();
  if (!existsSync(path)) return null;
  if (statSync(path).size > MAX_MIRROR_BYTES) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf-8'));
  } catch {
    // gravacao e' atomica (tmp + rename): JSON quebrado aqui foi editado a mao
    return null;
  }
}

export function writeMirror(data: unknown): void {
  const body = JSON.stringify(data);
  if (body.length > MAX_MIRROR_BYTES) throw new MirrorError('estado grande demais para o espelho');
  mkdirSync(config.cacheDir, { recursive: true });
  const path = pathOf();
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, body, { encoding: 'utf-8', mode: 0o600 });
  renameSync(tmp, path);
}
