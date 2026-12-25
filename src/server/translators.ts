import { discardBody, HttpError, httpFetch } from './http.ts';

export type Engine = 'auto' | 'llm' | 'google' | 'mymemory' | 'vision';

export interface EngineInfo {
  id: Engine;
  name: string;
  needsAi: boolean;
  note: string;
}

export const engines: EngineInfo[] = [
  {
    id: 'auto',
    name: 'Automático (sem IA primeiro)',
    needsAi: false,
    note: 'tenta Google, depois MyMemory, e recorre a IA apenas se os dois falharem',
  },
  {
    id: 'llm',
    name: 'IA (contexto)',
    needsAi: true,
    note: 'corrige ruído do OCR e entende gírias; depende do endpoint OpenAI-compatible',
  },
  {
    id: 'vision',
    name: 'IA com visão (lê a página)',
    needsAi: true,
    note: 'o modelo de visão lê os balões direto da imagem, sem Tesseract; exige Modelo de visão configurado',
  },
  {
    id: 'google',
    name: 'Google (sem IA)',
    needsAi: false,
    note: 'rápido e sem chave; traduz literal e não conserta erro de OCR',
  },
  {
    id: 'mymemory',
    name: 'MyMemory (sem IA)',
    needsAi: false,
    note: 'plano anônimo com cota diária; reserva quando o Google recusa',
  },
];

const LANG: Record<string, string> = {
  ja: 'ja',
  ko: 'ko',
  zh: 'zh-CN',
  'zh-hk': 'zh-TW',
  en: 'en',
  'pt-br': 'pt',
  pt: 'pt',
  es: 'es',
  'es-la': 'es',
  fr: 'fr',
  it: 'it',
  de: 'de',
  ru: 'ru',
  id: 'id',
};

const sourceOf = (lang: string | undefined): string => LANG[(lang ?? '').toLowerCase()] ?? 'auto';

/** Idiomas de chegada oferecidos na leitura. O primeiro e' o padrao. */
export const targets = [
  { id: 'pt-BR', name: 'Português (Brasil)' },
  { id: 'en', name: 'Inglês' },
  { id: 'es', name: 'Espanhol' },
  { id: 'fr', name: 'Francês' },
  { id: 'de', name: 'Alemão' },
  { id: 'it', name: 'Italiano' },
  { id: 'ja', name: 'Japonês' },
  { id: 'ko', name: 'Coreano' },
  { id: 'zh-CN', name: 'Chinês (simplificado)' },
  { id: 'ru', name: 'Russo' },
] as const;

export const DEFAULT_TARGET = targets[0].id;

/** Idioma de chegada so' pode vir da lista: ele entra na URL do tradutor. */
export const targetOf = (lang: string | undefined): string =>
  targets.find((t) => t.id.toLowerCase() === (lang ?? '').toLowerCase())?.id ?? DEFAULT_TARGET;

/**
 * Endpoint publico do Google Tradutor (mesmo que o widget usa). Sem chave, mas
 * responde 429 sob rajada: por isso um bloco por chamada, em serie, com recuo.
 */
async function googleTranslate(text: string, source: string, target: string): Promise<string> {
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${source}&tl=${target}&dt=t&q=` +
    encodeURIComponent(text);
  const res = await httpFetch(url, { accept: 'application/json', timeoutMs: 15_000, retries: 3 });
  if (!res.ok) {
    await discardBody(res);
    throw new HttpError(`google HTTP ${res.status}`, res.status);
  }
  // formato: [[["traduzido","original",...],...],...]
  const data = (await res.json()) as unknown[];
  const segments = (data[0] ?? []) as [string, ...unknown[]][];
  return segments
    .map((s) => s[0] ?? '')
    .join('')
    .trim();
}

/**
 * O que o usuario le no toast. Sem URL (a query levava o texto do balao) e com
 * a acao possivel: 429 do Google passa em ~1 min; cota do MyMemory nao volta hoje.
 */
function engineErrorMessage(engine: string, err: unknown): string {
  const status = err instanceof HttpError ? err.status : undefined;
  if (engine === 'mymemory' && (status === 403 || status === 429 || /quota|limit/i.test(String((err as Error).message)))) {
    return 'mymemory: cota esgotada — use Google ou IA';
  }
  if (status === 429) return `${engine}: limite de requisições (429) — aguarde ~1 min ou use o motor Automático`;
  if (status !== undefined) return `${engine} indisponível (HTTP ${status})`;
  return `${engine} indisponível: ${(err as Error).message}`;
}

async function myMemoryTranslate(text: string, source: string, target: string): Promise<string> {
  const pair = `${source === 'auto' ? 'en' : source}|${target}`;
  const url = `https://api.mymemory.translated.net/get?langpair=${encodeURIComponent(pair)}&q=${encodeURIComponent(text)}`;
  const res = await httpFetch(url, { accept: 'application/json', timeoutMs: 15_000, retries: 2 });
  if (!res.ok) {
    await discardBody(res);
    throw new HttpError(`mymemory HTTP ${res.status}`, res.status);
  }
  const data = (await res.json()) as {
    responseStatus?: number | string;
    responseData?: { translatedText?: string };
  };
  const status = Number(data.responseStatus ?? 200);
  // 403/429 (ou texto de cota) = limite diario do MyMemory, nao erro do texto
  if (status !== 200) throw new HttpError(`mymemory status ${status}`, status);
  return (data.responseData?.translatedText ?? '').trim();
}

/** Ruido de OCR quase nunca tem letras legiveis de verdade — simbolos isolados, digitos e pontuacao repetida nao contam. */
export const isNoise = (text: string): boolean => {
  const cleaned = text.replace(/^[|:;~^`'"\\/_-]+|[|:;~^`'"\\/_-]+$/g, '').trim();
  const letters = cleaned.replace(/[^\p{L}\p{N}]/gu, '');
  if (letters.length < 2) return true;
  if (/^[\p{P}\p{S}\s\d]+$/u.test(cleaned)) return true;
  const nonSpace = cleaned.replace(/\s/g, '').length;
  return nonSpace > 0 && letters.length / nonSpace < 0.45;
};

/**
 * Quantos baloes traduzem ao mesmo tempo. Os endpoints livres respondem 429 em
 * rajada, entao paralelismo aqui e' com teto: sem teto a pagina inteira dispara
 * de uma vez e o motor devolve erro em vez de traducao.
 */
/** Invalido (NaN, vazio, < 1) cai no padrao: com NaN `inFlight < CONCURRENCY` nunca vale e toda traducao fica esperando para sempre. */
export const parseConcurrency = (raw: string | undefined, fallback = 5): number => {
  const n = Math.floor(Number(raw?.trim() || fallback));
  return Number.isFinite(n) && n >= 1 ? n : fallback;
};
const CONCURRENCY = parseConcurrency(process.env['TRANSLATE_CONCURRENCY']);

/**
 * O teto e' do processo, nao da requisicao: o leitor traduz varias paginas em
 * paralelo, e um teto por chamada deixava N paginas x CONCURRENCY baloes
 * batendo no Google ao mesmo tempo — exatamente a rajada que devolve 429.
 */
export function createLimiter(max: number) {
  let inFlight = 0;
  const waiting: (() => void)[] = [];
  return {
    active: (): number => inFlight,
    async acquire(): Promise<void> {
      if (inFlight < max) {
        inFlight++;
        return;
      }
      // O slot chega ja contado: release() o repassa sem decrementar.
      await new Promise<void>((resolve) => waiting.push(resolve));
    },
    release(): void {
      // Decrementar antes de acordar a fila deixava quem chegasse nesse intervalo furar o teto.
      const next = waiting.shift();
      if (next) next();
      else inFlight--;
    },
  };
}
const { acquire, release } = createLimiter(CONCURRENCY);

/** map com teto global de concorrencia, preservando a ordem da entrada. */
async function mapPool<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  return Promise.all(
    items.map(async (item) => {
      await acquire();
      try {
        return await fn(item);
      } finally {
        release();
      }
    }),
  );
}

const fold = (s: string): string => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const sameText = (a: string, b: string): boolean => fold(a) === fold(b);

/** Teto por requisicao aos motores web: o texto vai na URL, e paragrafo de livro passa disso. */
const MAX_REQUEST_CHARS = 1500;

/**
 * Corta texto longo em pedacos que cabem numa requisicao, sempre em fim de
 * frase (ou, sem pontuacao, em espaco): cortar no meio da frase faria o motor
 * traduzir duas metades sem sentido.
 */
export function splitForRequest(text: string, max = MAX_REQUEST_CHARS): string[] {
  if (text.length <= max) return [text];
  const out: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const sentence = Math.max(...['. ', '! ', '? ', '… ', '。', '！', '？', '; '].map((mark) => window.lastIndexOf(mark) + mark.trimEnd().length));
    const cut = sentence > max * 0.4 ? sentence : window.lastIndexOf(' ') > 0 ? window.lastIndexOf(' ') : max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/**
 * Tradutores classicos nao sabem ignorar ruido de OCR nem juntar contexto, entao
 * o filtro de lixo e a limpeza acontecem aqui antes de gastar requisicao.
 */
export async function translateWithEngine(
  engine: Exclude<Engine, 'llm' | 'auto' | 'vision'>,
  blocks: { id: number; text: string }[],
  sourceLang: string | undefined,
  targetLang?: string,
): Promise<{ id: number; pt: string }[]> {
  const source = sourceOf(sourceLang);
  const target = targetOf(targetLang);
  const translate = engine === 'google' ? googleTranslate : myMemoryTranslate;
  let lastError = '';

  const results = await mapPool(blocks, async (block) => {
    const text = block.text.replace(/\s*\n\s*/g, ' ').trim();
    // ruido nao gasta requisicao — e tambem nao conta como tentativa
    if (isNoise(text)) return { id: block.id, pt: '', attempted: false, failed: false };
    try {
      // balao cabe numa chamada; paragrafo de livro vai em pedacos, na ordem, e volta colado
      const parts: string[] = [];
      for (const piece of splitForRequest(text)) parts.push(await translate(piece, source, target));
      const pt = parts.join(' ').trim();
      // o motor devolveu o proprio texto (nome proprio, onomatopeia, lixo de OCR): reletrar o
      // mesmo conteudo so' trocaria a arte original por uma fonte generica
      return { id: block.id, pt: sameText(pt, text) ? '' : pt, attempted: true, failed: false };
    } catch (err) {
      console.error(`[traducao/${engine}] bloco ${block.id}: ${(err as Error).message}`);
      lastError = engineErrorMessage(engine, err);
      return { id: block.id, pt: '', attempted: true, failed: true };
    }
  });

  const attempted = results.filter((r) => r.attempted).length;
  const failed = results.filter((r) => r.failed).length;
  // um bloco perdido e' aceitavel; o motor inteiro fora do ar precisa virar erro
  // para o modo automatico saber que tem de tentar o proximo
  if (attempted > 0 && failed === attempted) throw new Error(lastError || `${engine} indisponível`);
  // o bloco que falhou fica de fora: `pt` vazio quer dizer "deixe a arte original"
  return results.filter((r) => !r.failed).map((r) => ({ id: r.id, pt: r.pt }));
}
