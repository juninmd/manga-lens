import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { costOf, flushUsage, MAX_SERIES, recordUsage, resetUsage, usageReport } from '../src/server/ai-usage.ts';
import { config } from '../src/server/config.ts';
import server from '../src/server/index.ts';

const dir = await mkdtemp(join(tmpdir(), 'manga-lens-usage-'));
config.cacheDir = dir;
afterAll(() => rm(dir, { recursive: true, force: true }));

describe('uso da IA', () => {
  test('soma por obra e no total; custo so quando o provedor informa', async () => {
    await resetUsage();
    await recordUsage('Obra A', { inputTokens: 100, outputTokens: 40 }, { openrouter: { usage: { cost: 0.002 } } });
    await recordUsage('Obra A', { inputTokens: 10, outputTokens: 5 });
    await recordUsage('Obra B', { inputTokens: 1000, outputTokens: 0 });
    const r = await usageReport();
    expect(r.total).toEqual({ calls: 3, inputTokens: 1110, outputTokens: 45, costUsd: 0.002, pricedCalls: 1 });
    expect(r.series.map((s) => s.name)).toEqual(['Obra B', 'Obra A']);
    expect(r.series[1]).toMatchObject({ calls: 2, pricedCalls: 1 });
  });

  test('usage ausente ou lixo nao quebra nem soma NaN', async () => {
    await resetUsage();
    await recordUsage(undefined, undefined);
    await recordUsage('X', { inputTokens: Number.NaN, outputTokens: -5 }, { openrouter: { usage: { cost: 'caro' } } });
    expect((await usageReport()).total).toEqual({ calls: 2, inputTokens: 0, outputTokens: 0, costUsd: 0, pricedCalls: 0 });
    expect(costOf({ openrouter: { usage: { cost: -1 } } })).toBeUndefined();
  });

  test('sobrevive a reinicio e o limite de obras descarta a de menor uso', async () => {
    await resetUsage();
    for (let i = 0; i < MAX_SERIES + 1; i++) await recordUsage(`obra ${i}`, { inputTokens: i === 0 ? 1 : 50, outputTokens: 0 });
    await flushUsage();
    const r = await usageReport(MAX_SERIES + 5);
    expect(r.series).toHaveLength(MAX_SERIES);
    expect(r.series.some((s) => s.name === 'obra 0')).toBe(false);
    expect(r.total.calls).toBe(MAX_SERIES + 1);
  });

  test('rotas: le e zera', async () => {
    await recordUsage('Rota', { inputTokens: 7, outputTokens: 3 });
    const got = (await (await server.fetch(new Request('http://localhost/api/ai/usage'))).json()) as { total: { calls: number } };
    expect(got.total.calls).toBeGreaterThan(0);
    const reset = await server.fetch(new Request('http://localhost/api/ai/usage/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }));
    expect(((await reset.json()) as { total: { calls: number } }).total.calls).toBe(0);
  });
});
