import { userAgentForUrl } from './config.ts';

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

interface FetchOpts {
  method?: 'GET' | 'POST';
  body?: string;
  signal?: AbortSignal;
  referer?: string;
  accept?: string;
  timeoutMs?: number;
  bodyTimeoutMs?: number;
  retries?: number;
  headers?: Record<string, string>;
  /** `manual` devolve o 3xx cru para quem chama decidir se segue (proxy de imagem). */
  redirect?: RequestRedirect;
}

const MAX_UPSTREAM_REQUESTS = 16;
let activeRequests = 0;
const pendingRequests: (() => void)[] = [];

function requestSlot(signal: AbortSignal): Promise<() => void> {
  return new Promise((resolve, reject) => {
    let acquired = false;
    const abort = (): void => {
      if (acquired) return;
      const index = pendingRequests.indexOf(start);
      if (index >= 0) pendingRequests.splice(index, 1);
      reject(new Error('requisicao cancelada'));
    };
    const start = (): void => {
      acquired = true;
      signal.removeEventListener('abort', abort);
      activeRequests++;
      resolve(() => {
        activeRequests--;
        pendingRequests.shift()?.();
      });
    };
    if (signal.aborted) { abort(); return; }
    signal.addEventListener('abort', abort, { once: true });
    if (activeRequests < MAX_UPSTREAM_REQUESTS) start();
    else pendingRequests.push(start);
  });
}

const originFrom = (ref: string | undefined): string | undefined => {
  if (!ref) return undefined;
  try {
    return new URL(ref).origin;
  } catch {
    return undefined;
  }
};

/**
 * A URL completa fica so' no log: na mensagem (que chega ao usuario via /api/*)
 * ela carregava a query inteira — inclusive o texto do balao sendo traduzido.
 */
function upstreamError(status: number, url: string): HttpError {
  let host = url;
  // a query dos tradutores carrega o texto do balao: nem o log deve guarda-la
  let safeUrl = url;
  try {
    const u = new URL(url);
    host = u.host;
    safeUrl = u.origin + u.pathname;
  } catch {
    /* url relativa ou invalida: fica como esta' */
  }
  console.error(`[http] upstream ${status} em ${safeUrl}`);
  return new HttpError(`upstream ${status} (${host})`, status);
}

function wrapResponseBody(
  body: ReadableStream<Uint8Array> | null,
  release: () => void,
  ctrl: AbortController,
  bodyTimeoutMs: number,
  optsSignal?: AbortSignal,
): ReadableStream<Uint8Array> | null {
  if (!body) {
    release();
    return null;
  }
  const reader = body.getReader();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finished = false;
  let controllerRef: ReadableStreamDefaultController | undefined;

  const cleanup = (): void => {
    if (finished) return;
    finished = true;
    if (timer) clearTimeout(timer);
    if (optsSignal) optsSignal.removeEventListener('abort', onAbort);
    release();
  };

  const onAbort = (): void => {
    const err = new HttpError('requisicao cancelada', 504);
    ctrl.abort(err);
    try {
      controllerRef?.error(err);
    } catch {}
    cleanup();
    reader.cancel(err).catch(() => {});
  };

  const resetTimer = (controller: ReadableStreamDefaultController): void => {
    if (timer) clearTimeout(timer);
    if (bodyTimeoutMs > 0) {
      timer = setTimeout(() => {
        const err = new HttpError('timeout lendo corpo da resposta', 504);
        ctrl.abort(err);
        try {
          controller.error(err);
        } catch {}
        cleanup();
      }, bodyTimeoutMs);
    }
  };

  return new ReadableStream({
    start(controller) {
      controllerRef = controller;
      if (optsSignal) {
        if (optsSignal.aborted) {
          onAbort();
          return;
        }
        optsSignal.addEventListener('abort', onAbort, { once: true });
      }
      resetTimer(controller);
    },
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          cleanup();
          controller.close();
        } else {
          resetTimer(controller);
          controller.enqueue(value);
        }
      } catch (err) {
        cleanup();
        ctrl.abort(err);
        try {
          controller.error(err);
        } catch {}
      }
    },
    async cancel(reason) {
      cleanup();
      ctrl.abort(reason);
      await reader.cancel(reason).catch(() => {});
    },
  });
}

/**
 * Base do recuo entre tentativas (400 ms, 800 ms, 1,6 s...). Lida a cada chamada
 * para os testes poderem zerar: eles exercitam dezenas de 429/5xx e passavam a
 * maior parte do tempo dormindo nesse recuo, sem testar nada a mais com isso.
 */
const backoffMs = (attempt: number): number => {
  const base = Number(process.env['HTTP_BACKOFF_MS'] ?? 400);
  return (Number.isFinite(base) && base >= 0 ? base : 400) * 2 ** attempt;
};

/** Acima disso nao vale segurar o leitor esperando: desiste e devolve o 429/5xx. */
const MAX_RETRY_AFTER_MS = 10_000;

/** Retry-After em segundos ou data HTTP; ausente ou invalido devolve null. */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  const value = header?.trim();
  if (!value) return null;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : Math.max(0, at - now);
}

/** Descartar um corpo que nao sera lido libera o socket e a vaga do semaforo. */
export async function discardBody(res: Response): Promise<void> {
  await res.body?.cancel().catch(() => undefined);
}

/** fetch com UA de browser, timeout e retry com backoff em 429/5xx. */
export async function httpFetch(url: string, opts: FetchOpts = {}): Promise<Response> {
  const { referer, accept, timeoutMs = 20_000, bodyTimeoutMs = 30_000, retries = 2, redirect = 'follow' } = opts;
  let lastErr: unknown;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const signal = opts.signal ? AbortSignal.any([ctrl.signal, opts.signal]) : ctrl.signal;
    let release: (() => void) | undefined;
    try {
      release = await requestSlot(signal);
      const origin = originFrom(referer);
      const res = await fetch(url, {
        method: opts.method,
        body: opts.body,
        signal,
        redirect,
        headers: {
          'User-Agent': userAgentForUrl(url),
          'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8,ja;q=0.7',
          ...(accept ? { Accept: accept } : {}),
          ...(referer ? { Referer: referer, ...(origin ? { Origin: origin } : {}) } : {}),
          ...opts.headers,
        },
      });
      clearTimeout(timer);
      if (res.status === 429 || res.status >= 500) {
        // repetir antes do Retry-After pedido so' gasta cota e devolve outro 429
        const asked = retryAfterMs(res.headers.get('retry-after'));
        await discardBody(res);
        if (attempt < retries && (asked === null || asked <= MAX_RETRY_AFTER_MS)) {
          release();
          await Bun.sleep(Math.max(backoffMs(attempt), asked ?? 0));
          continue;
        }
        throw upstreamError(res.status, url);
      }
      const wrappedBody = wrapResponseBody(res.body, release, ctrl, bodyTimeoutMs, opts.signal);
      release = undefined;
      return new Response(wrappedBody, res);
    } catch (err) {
      clearTimeout(timer);
      release?.();
      // desistencia deliberada (429/5xx apos os retries) ja' carrega o status do
      // upstream; sem isto o proprio catch a converteria num generico 502
      if (err instanceof HttpError) throw err;
      if (opts.signal?.aborted) throw new HttpError('requisicao cancelada', 504);
      lastErr = err;
      if (attempt >= retries) break;
      await Bun.sleep(backoffMs(attempt));
    }
  }
  throw new HttpError(`falha de rede: ${String(lastErr)}`, 502);
}

export async function fetchJson<T>(url: string, opts: FetchOpts = {}): Promise<T> {
  const res = await httpFetch(url, { accept: 'application/json', ...opts });
  if (!res.ok) {
    await discardBody(res);
    throw upstreamError(res.status, url);
  }
  const body = await res.text();
  try {
    return JSON.parse(body) as T;
  } catch {
    // Cloudflare/manutencao devolvem 200 com HTML: "JSON Parse error: <" nao
    // dizia nada a quem le o aviso na busca
    const host = new URL(url).hostname;
    const hint = body.trimStart().startsWith('<') ? 'pagina HTML no lugar de JSON (bloqueio/manutencao?)' : 'JSON invalido';
    throw new HttpError(`${hint} (${host})`, 502);
  }
}

export async function fetchText(url: string, opts: FetchOpts = {}): Promise<string> {
  const res = await httpFetch(url, { accept: 'text/html,*/*', ...opts });
  if (!res.ok) {
    await discardBody(res);
    throw upstreamError(res.status, url);
  }
  return await res.text();
}
