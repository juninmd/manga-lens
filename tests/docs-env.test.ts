import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Postas pelo app desktop, pelo release ou pelo runtime: ninguem configura a mao. */
const INTERNAL = new Set(['PARENT_PID', 'MANGA_LENS_DESKTOP', 'APP_VERSION', 'NODE_ENV']);

const root = join(import.meta.dir, '..');

test('toda variavel de ambiente lida pelo servidor esta no .env.example', () => {
  const server = join(root, 'src/server');
  const used = new Set<string>();
  for (const file of readdirSync(server, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'))) {
    const code = readFileSync(join(server, file), 'utf8');
    for (const m of code.matchAll(/(?:process\.env(?:\.|\[')|\b(?:env|num)\(')([A-Z][A-Z0-9_]+)/g)) used.add(m[1]!);
  }
  const documented = new Set([...readFileSync(join(root, '.env.example'), 'utf8').matchAll(/^#? ?([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]!));
  expect(used.size).toBeGreaterThan(20);
  expect([...used].filter((name) => !documented.has(name) && !INTERNAL.has(name)).sort()).toEqual([]);
});
