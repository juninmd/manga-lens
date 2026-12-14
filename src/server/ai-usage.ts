import { mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.ts';

/** Quanto a IA gastou: so' o que o provedor informou. Sem tabela de precos propria. */
export interface UsageTotals {
  calls: number;
  inputTokens: number;
  outputTokens: number;
  /** soma do custo em dolares que o provedor devolveu (OpenRouter); 0 quando nenhuma chamada informou */
  costUsd: number;
  /** chamadas que trouxeram custo: com 0 a tela mostra so' tokens */
  pricedCalls: number;
}

export interface UsageReport {
  since: string;
  total: UsageTotals;
  series: ({ name: string } & UsageTotals)[];
}

export const MAX_SERIES = 100;
const SAVE_DELAY_MS = 2000;

const empty = (): UsageTotals => ({ calls: 0, inputTokens: 0, outputTokens: 0, costUsd: 0, pricedCalls: 0 });
const pathOf = (): string => join(config.cacheDir, 'ai-usage.json');

interface State {
  since: string;
  total: UsageTotals;
  series: Record<string, UsageTotals>;
}

let state: Promise<State> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

function sane(raw: unknown): UsageTotals {
  const r = (raw ?? {}) as Record<string, unknown>;
  return { calls: num(r.calls), inputTokens: num(r.inputTokens), outputTokens: num(r.outputTokens), costUsd: num(r.costUsd), pricedCalls: num(r.pricedCalls) };
}

function load(): Promise<State> {
  state ??= (async () => {
    const fresh: State = { since: new Date().toISOString(), total: empty(), series: {} };
    try {
      const raw = (await Bun.file(pathOf()).json()) as Partial<State>;
      const series: Record<string, UsageTotals> = {};
      for (const [k, v] of Object.entries(raw.series ?? {}).slice(0, MAX_SERIES)) series[k] = sane(v);
      return { since: typeof raw.since === 'string' ? raw.since : fresh.since, total: sane(raw.total), series };
    } catch {
      return fresh;
    }
  })();
  return state;
}

async function save(): Promise<void> {
  const s = await load();
  await mkdir(config.cacheDir, { recursive: true });
  const tmp = `${pathOf()}.${process.pid}.tmp`;
  await Bun.write(tmp, JSON.stringify(s));
  await rename(tmp, pathOf());
}

function scheduleSave(): void {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    void save().catch((err) => console.error(`[uso-ia] falha ao gravar: ${(err as Error).message}`));
  }, SAVE_DELAY_MS);
  (timer as { unref?: () => void }).unref?.();
}

function add(t: UsageTotals, input: number, output: number, cost: number | undefined): void {
  t.calls++;
  t.inputTokens += input;
  t.outputTokens += output;
  if (cost !== undefined) {
    t.costUsd += cost;
    t.pricedCalls++;
  }
}

/** Custo informado pelo OpenRouter em `providerMetadata.openrouter.usage.cost`; qualquer outro provedor: indefinido. */
export function costOf(providerMetadata: unknown): number | undefined {
  const cost = (providerMetadata as { openrouter?: { usage?: { cost?: unknown } } } | undefined)?.openrouter?.usage?.cost;
  return typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : undefined;
}

/** Soma uma chamada. Nunca lanca: contar o gasto nao pode derrubar a traducao. */
export async function recordUsage(
  series: string | undefined,
  usage: { inputTokens?: number | undefined; outputTokens?: number | undefined } | undefined,
  providerMetadata?: unknown,
): Promise<void> {
  try {
    const s = await load();
    const input = num(usage?.inputTokens);
    const output = num(usage?.outputTokens);
    const cost = costOf(providerMetadata);
    add(s.total, input, output, cost);
    const name = series?.trim().slice(0, 120);
    if (name) {
      if (!s.series[name] && Object.keys(s.series).length >= MAX_SERIES) {
        // a obra menos usada sai: o total continua contando tudo
        const least = Object.entries(s.series).sort((a, b) => a[1].inputTokens + a[1].outputTokens - (b[1].inputTokens + b[1].outputTokens))[0];
        if (least) delete s.series[least[0]];
      }
      add((s.series[name] ??= empty()), input, output, cost);
    }
    scheduleSave();
  } catch (err) {
    console.error(`[uso-ia] ${(err as Error).message}`);
  }
}

export async function usageReport(top = 10): Promise<UsageReport> {
  const s = await load();
  const series = Object.entries(s.series)
    .map(([name, t]) => ({ name, ...t }))
    .sort((a, b) => b.inputTokens + b.outputTokens - (a.inputTokens + a.outputTokens))
    .slice(0, top);
  return { since: s.since, total: s.total, series };
}

export async function resetUsage(): Promise<void> {
  state = Promise.resolve({ since: new Date().toISOString(), total: empty(), series: {} });
  if (timer) clearTimeout(timer);
  timer = null;
  await save();
}

/** Teste: esquece o estado em memoria (simula o processo reiniciado). */
export async function flushUsage(): Promise<void> {
  if (timer) clearTimeout(timer);
  timer = null;
  await save();
  state = null;
}
