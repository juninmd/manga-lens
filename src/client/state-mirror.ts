import { api } from './base.ts';
import { loadedFromStorage, onStoreWritten, persist, restoreSettings, store } from './state.ts';
import { adoptPayload, asPayload, localPayload, mergePayloads } from './sync.ts';

/**
 * Espelho do estado no disco do servidor (`<CACHE_DIR>/state.json`). O
 * localStorage tem teto de ~5 MB e some com "limpar dados": cheio, o progresso
 * novo ficava so' na memoria e morria ao fechar. O espelho recebe tudo a cada
 * gravacao e, no boot, devolve o que o localStorage perdeu.
 */

const DEBOUNCE_MS = 1500;
/** `keepalive` (fechar a janela) aceita no maximo 64 KB de corpo. */
const KEEPALIVE_MAX = 60 * 1024;

/** So' grava depois de restaurar: senao o padrao de um storage limpo apagaria o espelho bom. */
let ready = false;
let timer: number | undefined;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export const mirrorBody = (now = Date.now()): string =>
  JSON.stringify({ data: { ...localPayload(now), settings: store.settings } });

function push(flush: boolean): void {
  clearTimeout(timer);
  timer = undefined;
  const body = mirrorBody();
  const keepalive = flush && body.length <= KEEPALIVE_MAX;
  void fetch(api('/api/state'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive }).catch(() => undefined);
}

onStoreWritten((flush) => {
  if (!ready) return;
  if (flush) return push(true);
  clearTimeout(timer);
  timer = window.setTimeout(() => push(false), DEBOUNCE_MS);
});

// o localStorage ja' gravou, mas o envio ao disco ainda esperava o debounce: sai agora
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    if (timer !== undefined) push(true);
  });
}

/** Quantos itens o usuario tem: o aviso "restaurado" so' aparece quando isto cresce. */
const itemCount = (): number =>
  Object.keys(store.favorites).length +
  Object.keys(store.progress).length +
  store.bookmarks.length +
  Object.values(store.read).reduce((n, ids) => n + ids.length, 0);

/**
 * Junta o espelho com o estado local (o mais recente vence por item, como na
 * sincronizacao por pasta). `changed`: precisa regravar; `restored`: voltou
 * algo que o local nao tinha (vale um aviso).
 */
export function applyMirror(raw: unknown, now = Date.now()): { changed: boolean; restored: boolean } {
  const remote = asPayload(raw);
  if (!remote) return { changed: false, restored: false };
  const before = JSON.stringify({ ...localPayload(0), settings: store.settings });
  const count = itemCount();
  adoptPayload(mergePayloads(localPayload(), remote, now));
  // preferencias sao uma escolha so': as do espelho valem quando o local nao tinha nada
  const settingsBack = !loadedFromStorage && isObj(raw) && isObj(raw.settings);
  if (settingsBack) restoreSettings(raw.settings as Record<string, unknown>);
  return {
    changed: JSON.stringify({ ...localPayload(0), settings: store.settings }) !== before,
    restored: itemCount() > count || (settingsBack && count === 0 && itemCount() > 0),
  };
}

/** Boot: le o espelho, junta e libera as gravacoes. Devolve se algo voltou do disco. */
export async function restoreFromMirror(): Promise<boolean> {
  let result = { changed: false, restored: false };
  try {
    const res = await fetch(api('/api/state'));
    if (res.ok) result = applyMirror(((await res.json()) as { data?: unknown }).data);
  } catch {
    /* sem servidor: segue so' com o localStorage */
  }
  ready = true;
  // espelho ausente ou atrasado ganha a copia atual ja' no boot
  if (result.changed) persist();
  else push(false);
  return result.restored;
}
