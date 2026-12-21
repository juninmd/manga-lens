import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { config } from '../src/server/config.ts';
import { encodePath } from '../src/server/providers/local.ts';
import server from '../src/server/index.ts';

const box = await mkdtemp(join(tmpdir(), 'manga-lens-local-errors-'));
const root = join(box, 'biblioteca');
const savedRoots = [...config.localRoots];
const savedCache = config.cacheDir;

beforeAll(async () => {
  await mkdir(root, { recursive: true });
  await writeFile(join(root, 'corrompido.cbz'), 'PK\x03\x04lixo');
  config.localRoots.splice(0, config.localRoots.length, root);
  config.cacheDir = join(box, 'cache');
});

afterAll(async () => {
  config.localRoots.splice(0, config.localRoots.length, ...savedRoots);
  config.cacheDir = savedCache;
  await rm(box, { recursive: true, force: true });
});

const get = (path: string): Promise<Response> => Promise.resolve(server.fetch(new Request(`http://127.0.0.1${path}`)));

describe('erros da biblioteca local', () => {
  const cbz = encodePath(join(root, 'corrompido.cbz'));

  test('CBZ corrompido: paginas respondem 422 com a causa, nao 500 "falha interna"', async () => {
    const res = await get(`/api/pages?provider=local&chapter=${cbz}`);
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/CBZ invalido/);
    expect(body.error).not.toMatch(/falha interna/);
  });

  test('capa de CBZ corrompido nao e "acesso negado"', async () => {
    const res = await get(`/api/local/page?c=${cbz}&i=0`);
    expect(res.status).toBe(422);
    expect(await res.text()).not.toMatch(/acesso negado/);
  });

  test('id fora da biblioteca: serie responde 403, nao 500', async () => {
    const res = await get(`/api/series?provider=local&id=${encodePath('/etc')}`);
    expect(res.status).toBe(403);
  });

  test('caminho fora da biblioteca continua negado nas paginas', async () => {
    const res = await get(`/api/local/page?c=${encodePath('/etc')}&i=0`);
    expect(res.status).toBe(403);
  });
});
