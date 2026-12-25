import type { ContentType, TtsEngineId } from './api.ts';
import { plain } from '../shared/text.ts';

export type ReadingMode = 'single' | 'double' | 'strip';
export type FitMode = 'width' | 'page' | 'height' | 'free';

export type TranslateEngine = 'auto' | 'llm' | 'google' | 'mymemory' | 'vision';
export type LetterFont = 'comic' | 'sans' | 'serif';
export type TranslateMode = 'ocr' | 'ai' | 'vision';
export type AiProviderName = 'openrouter' | 'ollama' | 'openaicompatible';
export type Honorifics = 'keep' | 'adapt';
export type Tone = 'natural' | 'literal' | 'localized';
export type SfxMode = 'translate' | 'keep';
export type BookTheme = 'dark' | 'sepia' | 'light';
export type BookFont = 'serif' | 'sans';

export interface Settings {
  mode: ReadingMode;
  fit: FitMode;
  rtl: boolean;
  ocrLang: string;
  showOriginal: boolean;
  /** lente: a pagina fica original e a traducao aparece numa lupa ao segurar o ponteiro */
  lens: boolean;
  invertScroll: boolean;
  engine: TranslateEngine;
  /** traduz o capitulo inteiro sozinho assim que ele abre */
  autoTranslate: boolean;
  /** modo de traducao: OCR tradicional (motores web), IA (LLM sobre o texto do OCR) ou visao (o modelo le a pagina) */
  translateMode: TranslateMode;
  /** idioma de chegada da traducao (pt-BR, en, es...) */
  targetLang: string;
  /** familia usada para letreirar a traducao dentro do balao */
  font: LetterFont;
  /** provider de IA (openrouter, ollama, openaicompatible) */
  aiProvider: AiProviderName;
  /** modo IA: manda a pagina numerada ao modelo de visao junto do texto (mais tokens por pagina) */
  aiSeesPage: boolean;
  /** OCR acha o texto com o detector neural local (RT-DETR); desligado = so' a heuristica de baloes */
  neuralDetect: boolean;
  /** OCR: Tesseract (padrao) ou o modelo treinado em manga (so' japones; baixa na primeira vez) */
  ocrEngine: 'tesseract' | 'manga';
  /** corpo da letra no leitor de livro (px) */
  bookFontSize: number;
  /** estilo da traducao por IA: honorificos (-san, senpai) mantidos ou adaptados */
  honorifics: Honorifics;
  /** estilo da traducao por IA: natural, colada no original ou localizada */
  tone: Tone;
  /** onomatopeia: traduzir, ou deixar a arte original na pagina */
  sfx: SfxMode;
  /** leitor de livro: papel escuro, sepia ou claro */
  bookTheme: BookTheme;
  /** leitor de livro: original e traducao lado a lado */
  bookBilingual: boolean;
  bookFont: BookFont;
  /** leitura em voz alta: motor (local primeiro), voz e velocidade (1 = normal) */
  ttsEngine: TtsEngineId;
  ttsVoice: string;
  ttsRate: number;
  /** aviso do sistema quando um favorito ganha capitulo novo (pede permissao ao ligar) */
  notifyNewChapters: boolean;
}

export interface Bookmark {
  provider: string;
  seriesId: string;
  chapterId: string;
  chapterLabel: string;
  page: number;
  title: string;
  cover?: string;
  /** aba da obra; a biblioteca local mistura manga, HQ e livro na mesma fonte */
  contentType?: ContentType;
  at: number;
}

export interface Progress {
  seriesId: string;
  chapterId: string;
  chapterLabel: string;
  page: number;
  title: string;
  provider: string;
  cover?: string;
  contentType?: ContentType;
  /** total de páginas do capítulo; ausente em progresso salvo por versões antigas */
  pages?: number;
  at: number;
}

const KEY = 'manga-lens:v1';

interface Store {
  settings: Settings;
  favorites: Record<string, Favorite>;
  progress: Record<string, Progress>;
  /** capitulos ja' lidos, por serie */
  read: Record<string, string[]>;
  bookmarks: Bookmark[];
  /**
   * Lapides: quando algo foi removido (`fav:<obra>`, `prog:<obra>`, `bm:<fonte>:<cap>:<pag>`,
   * `unread:<obra>:<cap>`). Sem isto o espelho em disco e a sincronizacao trariam de volta
   * o que voce tirou nesta maquina. `reread:<obra>:<cap>` anula um `unread` mais antigo:
   * lido nao tem data propria para comparar.
   */
  removed: Record<string, number>;
}

const DEFAULTS: Store = {
  settings: {
    mode: 'single',
    fit: 'page',
    rtl: true,
    ocrLang: 'auto',
    autoTranslate: false,
    showOriginal: false,
    lens: false,
    invertScroll: false,
    engine: 'auto',
    // primeiro uso sem IA configurada: o motor web traduz sem chave nenhuma
    translateMode: 'ocr',
    targetLang: 'pt-BR',
    font: 'comic',
    aiProvider: 'ollama',
    aiSeesPage: false,
    neuralDetect: true,
    ocrEngine: 'tesseract',
    bookFontSize: 18,
    honorifics: 'keep',
    tone: 'natural',
    sfx: 'translate',
    bookTheme: 'dark',
    bookBilingual: false,
    bookFont: 'serif',
    // local por padrao: sem chave, sem custo, o texto nao sai da maquina
    ttsEngine: 'kokoro',
    ttsVoice: '',
    ttsRate: 1,
    notifyNewChapters: false,
  },
  favorites: {},
  progress: {},
  read: {},
  bookmarks: [],
  removed: {},
};

/**
 * O estado saiu do localStorage? Falso no primeiro uso, com o storage limpo,
 * bloqueado ou corrompido — e' quando o espelho em disco (state-mirror.ts)
 * tambem devolve as preferencias, nao so' favoritos e progresso.
 */
export let loadedFromStorage = false;

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    const parsed = JSON.parse(raw) as Partial<Store>;
    loadedFromStorage = true;
    return {
      settings: { ...DEFAULTS.settings, ...parsed.settings },
      favorites: parsed.favorites ?? {},
      progress: parsed.progress ?? {},
      read: parsed.read ?? {},
      bookmarks: parsed.bookmarks ?? [],
      removed: parsed.removed ?? {},
    };
  } catch {
    // JSON quebrado: o proximo persist() sobrescreveria o valor cru, que ainda
    // da' para recuperar a mao. Guarda uma copia antes de cair no padrao.
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) localStorage.setItem(`${KEY}.corrupt`, raw);
    } catch {
      /* sem espaco: nao ha' o que salvar */
    }
    return structuredClone(DEFAULTS);
  }
}

export const store: Store = load();

let saveTimer: number | undefined;
let storageWarned = false;

const writeListeners: ((flush: boolean) => void)[] = [];

/** Chamado a cada gravacao (o espelho em disco pega carona). `flush`: a janela esta' saindo. */
export function onStoreWritten(fn: (flush: boolean) => void): void {
  writeListeners.push(fn);
}

/** Preferencias vindas do espelho: so' as chaves conhecidas, por cima do padrao. */
export function restoreSettings(raw: Record<string, unknown>): void {
  const known = Object.fromEntries(Object.entries(raw).filter(([k]) => k in DEFAULTS.settings));
  store.settings = { ...DEFAULTS.settings, ...(known as Partial<Settings>) };
}

function writeNow(flush = false): void {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  for (const fn of writeListeners) fn(flush);
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
    storageWarned = false;
  } catch (err) {
    // quota cheia ou storage bloqueado: nao trava a leitura, mas avisa uma vez
    // (antes o progresso sumia calado no proximo boot)
    if (!storageWarned) {
      storageWarned = true;
      window.dispatchEvent(new CustomEvent('ml:storage-failed', { detail: (err as Error)?.name ?? 'erro' }));
    }
  }
}

export function persist(): void {
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(writeNow, 200);
}

/**
 * O debounce economiza escrita durante a leitura, mas a janela pode morrer antes
 * de ele disparar — fechar o app logo depois de virar a pagina perdia a posicao.
 * `pagehide` cobre fechar/navegar; `visibilitychange` cobre o app mandado para o
 * fundo no desktop, que nem sempre chega a emitir `pagehide`.
 */
if (typeof window !== 'undefined') {
  const flush = (): void => {
    if (saveTimer !== undefined) writeNow(true);
  };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
}

export const seriesKey = (provider: string, id: string): string => `${provider}:${id}`;

/** O estilo de traducao como vai ao servidor (so' os motores de IA usam). */
export const translateStyle = (): { honorifics: Honorifics; tone: Tone; sfx: SfxMode } => ({
  honorifics: store.settings.honorifics,
  tone: store.settings.tone,
  sfx: store.settings.sfx,
});

export interface Favorite {
  provider: string;
  id: string;
  title: string;
  cover?: string;
  contentType?: ContentType;
  at: number;
  /** capitulos vistos na ultima vez que a obra foi aberta ou conferida */
  knownCount?: number;
  /** capitulos novos desde `knownCount` (zera quando a obra e' aberta) */
  newChapters?: number;
  /** ultima consulta a fonte, para nao martelar o provider a cada boot */
  checkedAt?: number;
}

export function toggleFavorite(s: Pick<Favorite, 'provider' | 'id' | 'title' | 'cover' | 'contentType'>): boolean {
  const k = seriesKey(s.provider, s.id);
  if (store.favorites[k]) {
    delete store.favorites[k];
    store.removed[`fav:${k}`] = Date.now();
    persist();
    return false;
  }
  delete store.removed[`fav:${k}`];
  // quem chama passa a obra inteira: so' estes campos vao para o armazenamento
  store.favorites[k] = { provider: s.provider, id: s.id, title: s.title, cover: s.cover, contentType: s.contentType, at: Date.now() };
  persist();
  return true;
}

export const isFavorite = (provider: string, id: string): boolean => Boolean(store.favorites[seriesKey(provider, id)]);

/** Favoritos do mais recente para o mais antigo. */
export const favorites = (): Favorite[] => Object.values(store.favorites).sort((a, b) => b.at - a.at);

/** Obra aberta: o que esta' na lista agora passa a ser "visto". */
export function markChaptersSeen(provider: string, id: string, count: number): void {
  const fav = store.favorites[seriesKey(provider, id)];
  if (!fav || (fav.knownCount === count && !fav.newChapters)) return;
  fav.knownCount = count;
  fav.newChapters = 0;
  fav.checkedAt = Date.now();
  persist();
  window.dispatchEvent(new CustomEvent('ml:favorites-updated'));
}

export function saveProgress(p: Omit<Progress, 'at'>): void {
  store.progress[seriesKey(p.provider, p.seriesId)] = {
    seriesId: p.seriesId,
    chapterId: p.chapterId,
    chapterLabel: p.chapterLabel,
    page: p.page,
    title: p.title,
    provider: p.provider,
    cover: p.cover,
    contentType: p.contentType,
    pages: p.pages,
    at: Date.now(),
  };
  persist();
}

/** Fração lida (0..100) da página atual no capítulo; null sem total conhecido. */
export function progressPercent(page: number, pages?: number): number | null {
  if (!pages || !Number.isFinite(pages) || pages < 1) return null;
  const clamped = Math.min(Math.max(Number.isFinite(page) ? page : 0, 0), pages - 1);
  return Math.round(((clamped + 1) / pages) * 100);
}

export const getProgress = (provider: string, seriesId: string): Progress | undefined =>
  store.progress[seriesKey(provider, seriesId)];

/**
 * Atualiza capa e aba de uma obra em todos os lugares que as repetem. Capa e'
 * salva ja' assinada; assinatura feita por um servidor antigo responde 403 para
 * sempre, e sem regravar a entrada o favorito ficaria sem imagem ate' o usuario
 * desfavoritar e favoritar de novo. Entrada gravada antes de existir `contentType`
 * ganha a aba certa na proxima vez que a obra abre.
 */
export function updateStoredSeries(provider: string, id: string, patch: { cover?: string; contentType?: ContentType }): void {
  const key = seriesKey(provider, id);
  const entries = [
    store.favorites[key],
    store.progress[key],
    ...store.bookmarks.filter((m) => m.provider === provider && m.seriesId === id),
  ];
  let changed = false;
  for (const entry of entries) {
    if (!entry) continue;
    if (patch.cover && entry.cover !== patch.cover) {
      entry.cover = patch.cover;
      changed = true;
    }
    if (patch.contentType && entry.contentType !== patch.contentType) {
      entry.contentType = patch.contentType;
      changed = true;
    }
  }
  if (changed) persist();
}

// ---------- capitulos lidos ----------

/**
 * O Set fica guardado por serie. Montar um novo a cada consulta parecia barato,
 * mas `isChapterRead` e' chamado uma vez por linha da lista: em obra longa (Naruto
 * tem 701 capitulos) sao 701 Sets construidos, ~490 mil insercoes, a cada
 * renderizacao do painel — e o painel re-renderiza a cada capitulo marcado.
 */
const readCache = new Map<string, Set<string>>();

/** `store.read` trocado por inteiro (sincronizacao, espelho): o cache envelheceu. */
export const resetReadCache = (): void => readCache.clear();

const readSet = (provider: string, seriesId: string): Set<string> => {
  const key = seriesKey(provider, seriesId);
  let set = readCache.get(key);
  if (!set) {
    set = new Set(store.read[key] ?? []);
    readCache.set(key, set);
  }
  return set;
};

export const isChapterRead = (provider: string, seriesId: string, chapterId: string): boolean =>
  readSet(provider, seriesId).has(chapterId);

export const readCount = (provider: string, seriesId: string): number =>
  (store.read[seriesKey(provider, seriesId)] ?? []).length;

/**
 * "Continuar" num capitulo ja' terminado (marcado lido ou salvo na ultima pagina)
 * devolve o seguinte no mesmo idioma; senao `undefined` (retoma o proprio).
 */
export function nextUnreadChapter<C extends { id: string; lang?: string; pages?: number }>(
  detail: { provider: string; id: string; chapters: C[] },
  chapter: C,
  page: number,
): C | undefined {
  const finished =
    // `pages: 0` (desconhecido) nao pode contar como terminado — mesma regra de resumePage
    isChapterRead(detail.provider, detail.id, chapter.id) || (chapter.pages ? page >= chapter.pages - 1 : false);
  if (!finished) return undefined;
  const same = detail.chapters.filter((c) => (c.lang ?? '') === (chapter.lang ?? ''));
  const i = same.findIndex((c) => c.id === chapter.id);
  return i >= 0 ? same[i + 1] : undefined;
}

export function markChapterRead(provider: string, seriesId: string, chapterId: string, read = true): void {
  markUpTo(provider, seriesId, [chapterId], read);
}

/** Volta so' as preferencias (modo, ajuste, motor, idiomas, letra) ao padrao; favoritos e progresso ficam. */
export function resetSettings(): void {
  store.settings = structuredClone(DEFAULTS.settings);
  persist();
}

/** Marca (ou desmarca) varios capitulos de uma vez — como se pega uma serie no meio. */
export function markUpTo(provider: string, seriesId: string, chapterIds: string[], read = true): void {
  const set = readSet(provider, seriesId);
  const key = seriesKey(provider, seriesId);
  for (const id of chapterIds) {
    if (set.has(id) === read) continue;
    if (read) set.add(id);
    else set.delete(id);
    const [mine, other] = read ? ['reread', 'unread'] : ['unread', 'reread'];
    const against = store.removed[`${other}:${key}:${id}`];
    // sem lapide anterior, "lido" nao precisa anular nada
    if (!read || against !== undefined) store.removed[`${mine}:${key}:${id}`] = Math.max(Date.now(), (against ?? 0) + 1);
  }
  store.read[seriesKey(provider, seriesId)] = [...set];
  persist();
}

// ---------- marcadores ----------

/** Identidade de um marcador; a mesma chave serve de lapide em `removed`. */
export const bookmarkKey = (m: Pick<Bookmark, 'provider' | 'chapterId' | 'page'>): string => `bm:${m.provider}:${m.chapterId}:${m.page}`;

const sameSpot = (a: Bookmark, provider: string, chapterId: string, page: number): boolean =>
  a.provider === provider && a.chapterId === chapterId && a.page === page;

export function toggleBookmark(mark: Omit<Bookmark, 'at'>): boolean {
  const i = store.bookmarks.findIndex((b) => sameSpot(b, mark.provider, mark.chapterId, mark.page));
  const tomb = bookmarkKey(mark);
  if (i >= 0) {
    store.bookmarks.splice(i, 1);
    store.removed[tomb] = Date.now();
    persist();
    return false;
  }
  delete store.removed[tomb];
  store.bookmarks.unshift({ ...mark, at: Date.now() });
  store.bookmarks = store.bookmarks.slice(0, 200);
  persist();
  return true;
}

export const hasBookmark = (provider: string, chapterId: string, page: number): boolean =>
  store.bookmarks.some((b) => sameSpot(b, provider, chapterId, page));

export const bookmarks = (): Bookmark[] => [...store.bookmarks].sort((a, b) => b.at - a.at);

/** Mesma obra em duas fontes: chave por titulo, sem pontuacao nem caixa, em qualquer alfabeto. */
export const titleKey = (title: string): string =>
  plain(title).replace(/[^\p{L}\p{N}\p{M}]/gu, '');

/**
 * Progresso mais recente por obra (a mesma obra em dois sites aparecia duas vezes).
 * Compromisso: duas obras diferentes com o mesmo titulo exato (ex. dois "Monster")
 * tambem colapsam — raro, e a outra continua acessivel pelo painel/favoritos.
 */
export const recentReads = (keep: (p: Progress) => boolean = () => true): Progress[] => {
  const seen = new Set<string>();
  const out: Progress[] = [];
  for (const p of Object.values(store.progress).sort((a, b) => b.at - a.at)) {
    // filtrar depois do corte em 12 escondia as HQs lidas atras de 12 mangas recentes
    if (!keep(p)) continue;
    const key = titleKey(p.title) || seriesKey(p.provider, p.seriesId);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
    if (out.length >= 12) break;
  }
  return out;
};

// ---------- backup (export/import) ----------

interface StoreBackup {
  version: 1;
  exportedAt: string;
  store: Store;
}

/** JSON baixavel com favoritos, progresso, marcadores e capitulos lidos — para trocar de maquina sem perder nada. */
export function exportStore(): string {
  const payload: StoreBackup = { version: 1, exportedAt: new Date().toISOString(), store };
  return JSON.stringify(payload, null, 2);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Descarta entradas que nao sao objeto (null, numero, array) de um mapa importado. */
function onlyRecords(map: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(map).filter(([, v]) => isRecord(v)));
}

/**
 * Faz o estado restaurado vencer as copias que ainda guardam o estado antigo (espelho em
 * disco, pasta sincronizada): la' vale o mais recente por item, e o backup e' sempre o mais
 * velho — sem isto a importacao era desfeita ja' no recarregar da pagina.
 */
function outrank(next: Store, now: number): void {
  const removed: Store['removed'] = { ...next.removed, ...store.removed };
  const settle = <T extends { at: number }>(tomb: (k: string) => string, old: Record<string, T>, fresh: Record<string, T>): void => {
    for (const k of Object.keys(old)) if (!fresh[k]) removed[tomb(k)] = now;
    for (const [k, v] of Object.entries(fresh)) {
      const cur = old[k];
      const at = v.at ?? 0;
      v.at = Math.max(at, (removed[tomb(k)] ?? -1) + 1, cur && cur.at > at ? cur.at + 1 : 0);
      delete removed[tomb(k)];
    }
  };
  settle((k) => `fav:${k}`, store.favorites, next.favorites);
  settle((k) => `prog:${k}`, store.progress, next.progress);
  const byKey = (list: Bookmark[]): Record<string, Bookmark> => Object.fromEntries(list.map((m) => [bookmarkKey(m), m]));
  settle((k) => k, byKey(store.bookmarks), byKey(next.bookmarks));
  for (const key of new Set([...Object.keys(store.read), ...Object.keys(next.read)])) {
    const fresh = new Set(next.read[key] ?? []);
    for (const id of store.read[key] ?? []) if (!fresh.has(id)) removed[`unread:${key}:${id}`] = now;
    for (const id of fresh) {
      const gone = removed[`unread:${key}:${id}`];
      if (gone !== undefined) removed[`reread:${key}:${id}`] = Math.max(now, gone + 1);
    }
  }
  next.removed = removed;
}

/** Sobrescreve o estado a partir de um backup exportado por `exportStore`. Falha sem tocar no estado atual se o JSON for invalido ou incompleto. */
export function importStore(json: string): { ok: true } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: 'arquivo não é um JSON válido' };
  }
  const backup = parsed as Partial<StoreBackup> | null;
  const s = isRecord(backup) ? (backup.store as Partial<Store> | undefined) : undefined;
  // `typeof null === 'object'` e array tambem: os dois passavam e corrompiam o estado
  if (
    !isRecord(s) ||
    !isRecord(s.settings) ||
    !isRecord(s.favorites) ||
    !isRecord(s.progress) ||
    !isRecord(s.read) ||
    !Array.isArray(s.bookmarks)
  ) {
    return { ok: false, error: 'arquivo não parece um backup do MangaLens' };
  }
  const next: Store = {
    settings: { ...DEFAULTS.settings, ...s.settings },
    favorites: onlyRecords(s.favorites) as Store['favorites'],
    progress: onlyRecords(s.progress) as Store['progress'],
    read: Object.fromEntries(Object.entries(s.read).filter(([, v]) => Array.isArray(v))) as Store['read'],
    bookmarks: s.bookmarks.filter(isRecord) as unknown as Bookmark[],
    removed: isRecord(s.removed) ? (s.removed as Store['removed']) : {},
  };
  outrank(next, Date.now());
  Object.assign(store, next);
  readCache.clear();
  persist();
  return { ok: true };
}
