import {
  getBookChapter,
  getTargets,
  getTtsEngines,
  humanizeError,
  saveTtsConfig,
  translate,
  type ChapterRef,
  type SeriesDetail,
  type TargetLangInfo,
  type TtsEngineId,
  type TtsEngineInfo,
} from './api.ts';
import { openGlossary } from './glossary.ts';
import { markChapterRead, persist, saveProgress, store, translateStyle, type BookTheme, type Honorifics, type Tone } from './state.ts';
import { browserSpeechAvailable, Speaker, systemVoices } from './tts.ts';
import { el, toast } from './ui.ts';
import { BOOK_SHORTCUTS, closeShortcutHelp, toggleShortcutHelp } from './shortcuts.ts';

interface Para {
  id: number;
  text: string;
  pt?: string;
  /** linha do paragrafo: no modo bilingue guarda as duas colunas */
  row: HTMLDivElement;
  node: HTMLParagraphElement;
  /** coluna do original no modo bilingue; vazia ate' o paragrafo ser traduzido */
  src: HTMLParagraphElement;
}

/** Paragrafos por requisicao. Lote grande economiza chamada; lote enorme estoura o contexto do modelo. */
const BATCH = 10;
/** Letras por requisicao: dez paragrafos de romance russo passam de 10 mil letras, e ai' o teto e' este. */
const BATCH_CHARS = 3600;
/** Lotes simultaneos — o mesmo teto de paginas do leitor de imagem, pela mesma razao (429). */
const PARALLEL = 3;
const FONT_MIN = 14;
const FONT_MAX = 28;
/** paragrafos do fim do lote anterior que acompanham o proximo, so' como contexto */
const CONTEXT_PARAS = 2;

const THEMES: [BookTheme, string][] = [
  ['dark', 'escuro'],
  ['sepia', 'sépia'],
  ['light', 'claro'],
];

const TTS_RATES: [number, string][] = [
  [0.75, '0.75x'],
  [1, '1x'],
  [1.25, '1.25x'],
  [1.5, '1.5x'],
  [1.75, '1.75x'],
  [2, '2x'],
];

const isAbortError = (err: unknown): boolean => err instanceof DOMException && err.name === 'AbortError';

/**
 * Corta o capitulo em lotes por quantidade E por tamanho. So' por quantidade, um
 * lote de paragrafos longos passava do que o modelo devolve inteiro e a resposta
 * vinha cortada no meio.
 */
export function batchParagraphs<T extends { text: string }>(paras: T[], maxCount = BATCH, maxChars = BATCH_CHARS): T[][] {
  const lots: T[][] = [];
  let current: T[] = [];
  let chars = 0;
  for (const p of paras) {
    if (current.length && (current.length >= maxCount || chars + p.text.length > maxChars)) {
      lots.push(current);
      current = [];
      chars = 0;
    }
    current.push(p);
    chars += p.text.length;
  }
  if (current.length) lots.push(current);
  return lots;
}

/**
 * Leitor de livro: EPUB, TXT e afins nao tem pagina nem balao, entao o OCR nao
 * entra. O capitulo chega como paragrafos numerados do servidor e vai ao mesmo
 * `/api/ai/translate` que o leitor de manga usa, em modo prosa — so' o palco e' outro.
 */
export class BookReader {
  private host = el('section', {
    class: 'ml-book sn-theme-dark',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Leitor de livro',
    tabindex: '-1',
  });
  private titleEl = el('div', { class: 'ml-book-title' });
  private article = el('article', { class: 'ml-book-page' });
  private statusEl = el('span', { class: 'ml-book-status', role: 'status', 'aria-live': 'polite' }, '');
  private progressFill = el('div', { class: 'ml-progress-fill' });
  private progressBar = el(
    'div',
    {
      class: 'ml-progress',
      role: 'progressbar',
      'aria-valuemin': '0',
      'aria-valuemax': '100',
      'aria-valuenow': '0',
      hidden: true,
    },
    this.progressFill,
  );
  private translateBtn = el(
    'button',
    { class: 'ml-btn ml-btn-sm ml-btn-action-primary', onclick: () => this.toggleTranslate() },
    'traduzir',
  );
  private chapterSelect = el('select', {
    class: 'ml-select ml-select-sm ml-book-toc',
    'aria-label': 'Sumário: ir para o capítulo',
    onchange: () => this.goToChapter(this.chapterSelect.value),
  });
  private bilingualBtn = el(
    'button',
    { class: 'ml-btn ml-btn-sm', onclick: () => this.toggleBilingual(), title: 'Original e tradução lado a lado (B)' },
    '◫ bilíngue',
  );
  private themeBtn = el('button', { class: 'ml-btn ml-btn-sm', onclick: () => this.cycleTheme() }, '');
  private fontBtn = el('button', { class: 'ml-btn ml-btn-sm', onclick: () => this.toggleFont() }, '');
  /** opcoes de traducao: popover nativo (fecha no Esc e no clique fora, sem codigo) */
  private optionsEl = el('div', { class: 'ml-book-options', id: 'ml-book-options', popover: 'auto', 'aria-label': 'Opções de tradução' });
  private targets: TargetLangInfo[] = [];
  /** leitura em voz alta */
  private speakBtn = el(
    'button',
    { class: 'ml-btn ml-btn-sm', onclick: () => this.toggleSpeech(), title: 'Ler em voz alta a partir do parágrafo visível (L)', 'aria-pressed': 'false' },
    '🔊 ouvir',
  );
  private ttsEl = el('div', { class: 'ml-book-options ml-book-tts', id: 'ml-book-tts', popover: 'auto', 'aria-label': 'Opções de voz' });
  private ttsEngines: TtsEngineInfo[] = [];
  private speaker?: Speaker;
  private speakingIndex = -1;
  /** fim do capitulo lendo: o proximo abre e continua falando */
  private speakOnOpen = false;
  /** fio fino no topo: quanto do capitulo ja' rolou */
  private readFill = el('div', { class: 'ml-book-read-fill' });

  private detail?: SeriesDetail;
  private chapter?: ChapterRef;
  private paras: Para[] = [];
  private busy = false;
  private abort?: AbortController;
  /** invalida trabalho de um capitulo que ja' foi trocado */
  private gen = 0;
  private saveTimer?: number;
  /**
   * Traducoes desta sessao, por capitulo+idioma+motor: voltar a um capitulo ja'
   * traduzido nao paga a traducao de novo. Vive na memoria — fechar o app zera.
   */
  private translated = new Map<string, Map<number, string>>();

  onChapterChange?: (detail: SeriesDetail, chapter: ChapterRef) => void;

  constructor(private readonly onExit: () => void) {
    document.body.append(this.host);
    this.host.append(this.buildTopBar(), this.article, this.optionsEl, this.ttsEl);
    this.optionsEl.addEventListener('toggle', (e) => {
      if ((e as ToggleEvent).newState === 'open') this.buildOptions();
    });
    this.ttsEl.addEventListener('toggle', (e) => {
      if ((e as ToggleEvent).newState === 'open') void this.loadTtsEngines().then(() => this.buildTtsOptions());
    });
    // vozes do sistema chegam depois do primeiro getVoices() em alguns navegadores
    if (browserSpeechAvailable()) speechSynthesis.addEventListener('voiceschanged', () => {
      if (this.ttsEl.matches(':popover-open')) this.buildTtsOptions();
    });
    void getTargets()
      .then((t) => {
        this.targets = t;
      })
      .catch(() => undefined);
    // no documento: reconstruir as opcoes tirava o foco de dentro do leitor e os atalhos morriam
    document.addEventListener('keydown', (e) => this.onKey(e));
    this.article.addEventListener('scroll', () => {
      this.scheduleSave();
      this.paintReadProgress();
      this.markReadAtEnd();
    });
    this.applyLook();
  }

  private buildTopBar(): HTMLElement {
    return el(
      'header',
      { class: 'ml-book-top' },
      el(
        'div',
        { class: 'ml-top-left' },
        el('button', { class: 'ml-btn ml-btn-ghost', onclick: () => this.close(), 'aria-label': 'Voltar ao catálogo' }, '‹ voltar'),
        this.titleEl,
      ),
      el(
        'div',
        { class: 'ml-top-center' },
        el('button', { class: 'ml-btn ml-btn-sm', onclick: () => this.goChapter(-1), 'aria-label': 'Capítulo anterior', title: 'Capítulo anterior ([)' }, '«'),
        this.chapterSelect,
        el('button', { class: 'ml-btn ml-btn-sm', onclick: () => this.goChapter(1), 'aria-label': 'Próximo capítulo', title: 'Próximo capítulo (])' }, '»'),
        this.translateBtn,
        this.progressBar,
        this.statusEl,
      ),
      el(
        'div',
        { class: 'ml-top-right' },
        this.speakBtn,
        el('button', { class: 'ml-btn ml-btn-sm', popovertarget: 'ml-book-tts', title: 'Motor de voz (Kokoro, Piper, SaaS), voz e velocidade', 'aria-label': 'Opções de voz' }, '⚙ voz'),
        this.bilingualBtn,
        el(
          'button',
          {
            class: 'ml-btn ml-btn-sm',
            onclick: () => this.showGlossary(),
            title: 'Glossário da obra: nomes e termos que a tradução por IA mantém iguais (G)',
          },
          '📖 glossário',
        ),
        el(
          'button',
          { class: 'ml-btn ml-btn-sm', popovertarget: 'ml-book-options', title: 'Motor, idioma de chegada e estilo da tradução' },
          '⚙ tradução',
        ),
        this.themeBtn,
        this.fontBtn,
        el('button', { class: 'ml-btn ml-btn-sm', onclick: () => this.bumpFont(-2), 'aria-label': 'Diminuir a letra' }, 'A-'),
        el('button', { class: 'ml-btn ml-btn-sm', onclick: () => this.bumpFont(2), 'aria-label': 'Aumentar a letra' }, 'A+'),
      ),
      el('div', { class: 'ml-book-read', 'aria-hidden': 'true' }, this.readFill),
    );
  }

  get isOpen(): boolean {
    return this.host.classList.contains('is-open');
  }

  isShowing(provider: string, seriesId: string, chapterId: string): boolean {
    return this.isOpen && this.detail?.provider === provider && this.detail.id === seriesId && this.chapter?.id === chapterId;
  }

  async open(detail: SeriesDetail, chapter: ChapterRef, startBlock = 0): Promise<void> {
    const gen = ++this.gen;
    this.cancel();
    const keepSpeaking = this.speakOnOpen;
    this.speakOnOpen = false;
    this.stopSpeech();
    this.detail = detail;
    this.chapter = chapter;
    this.paras = [];
    this.host.classList.add('is-open');
    this.host.focus({ preventScroll: true });
    this.titleEl.textContent = detail.title;
    this.titleEl.title = `${detail.title} — ${chapter.title ?? `cap. ${chapter.number ?? ''}`}`;
    this.fillToc(detail, chapter);
    this.article.replaceChildren(el('p', { class: 'ml-book-note' }, 'carregando o capítulo...'));
    this.setProgress(0, 0);
    this.paintReadProgress();

    let blocks: { id: number; text: string }[];
    try {
      blocks = (await getBookChapter(detail.provider, chapter.id)).blocks;
    } catch (err) {
      if (gen !== this.gen) return;
      this.article.replaceChildren(el('p', { class: 'ml-book-note' }, `não consegui abrir o capítulo: ${humanizeError(err)}`));
      return;
    }
    if (gen !== this.gen) return;

    this.paras = blocks.map((b) => {
      const node = el('p', { class: 'ml-book-p', dataset: { id: String(b.id) } }, b.text);
      const src = el('p', { class: 'ml-book-src', lang: detail.origin && detail.origin !== 'unknown' ? detail.origin : undefined });
      const row = el('div', { class: 'ml-book-row' }, src, node);
      node.addEventListener('click', () => this.toggleOriginal(b.id));
      return { id: b.id, text: b.text, row, node, src };
    });
    this.article.replaceChildren(
      ...(this.paras.length ? this.paras.map((p) => p.row) : [el('p', { class: 'ml-book-note' }, 'capítulo sem texto')]),
    );
    this.statusEl.textContent = `${this.paras.length} parágrafos`;
    // capitulo ja' traduzido nesta sessao volta pronto
    const known = this.translated.get(this.cacheKey());
    if (known) for (const [id, pt] of known) this.applyTranslation(id, pt);
    this.scrollTo(startBlock);
    this.paintReadProgress();
    // sem rolar nada, "continuar lendo" ficava no capitulo anterior
    this.saveNow();
    this.markReadAtEnd();
    if (store.settings.autoTranslate && this.paras.some((p) => !p.pt)) void this.runTranslate();
    if (keepSpeaking) this.startSpeech(0);
  }

  /** O sumario na barra: o capitulo atual vira o titulo, e trocar e' um clique. */
  private fillToc(detail: SeriesDetail, chapter: ChapterRef): void {
    this.chapterSelect.replaceChildren(
      ...detail.chapters.map((c, i) => el('option', { value: c.id, selected: c.id === chapter.id }, `${i + 1}. ${c.title ?? `Capítulo ${c.number ?? i + 1}`}`)),
    );
  }

  close(): void {
    closeShortcutHelp();
    this.speakOnOpen = false;
    this.stopSpeech();
    this.cancel();
    this.gen++;
    this.host.classList.remove('is-open');
    this.onExit();
  }

  private cancel(): void {
    this.abort?.abort();
    this.abort = undefined;
    this.busy = false;
    this.translateBtn.textContent = 'traduzir';
    this.setProgress(0, 0);
  }

  private toggleTranslate(): void {
    if (this.busy) {
      this.cancel();
      this.statusEl.textContent = 'tradução cancelada';
      return;
    }
    void this.runTranslate();
  }

  /**
   * Motor: no modo OCR o livro usa o mesmo motor web do manga; em IA ou visao
   * cai em `llm` — sem pagina para olhar, o motor de visao nao teria o que ler.
   */
  private engineFor(): string {
    const s = store.settings;
    if (s.translateMode !== 'ocr') return 'llm';
    return s.engine === 'vision' || s.engine === 'llm' ? 'auto' : s.engine;
  }

  /** Mesmo capitulo em outro idioma, motor ou estilo e' outra traducao. */
  private cacheKey(): string {
    const s = store.settings;
    return [this.detail?.provider, this.detail?.id, this.chapter?.id, s.targetLang, this.engineFor(), s.tone, s.honorifics].join('|');
  }

  private setProgress(done: number, total: number): void {
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    this.progressBar.hidden = total <= 0;
    this.progressFill.style.transform = `scaleX(${pct / 100})`;
    this.progressBar.setAttribute('aria-valuenow', String(pct));
    this.progressBar.setAttribute('aria-valuetext', total > 0 ? `${done}/${total} trechos` : '');
  }

  private async runTranslate(): Promise<void> {
    if (this.busy || !this.detail || !this.chapter || !this.paras.length) return;
    const gen = this.gen;
    const detail = this.detail;
    const chapter = this.chapter;
    const abort = new AbortController();
    this.abort = abort;
    this.busy = true;
    this.translateBtn.textContent = '✖ cancelar';

    // so' o que falta: cancelar e retomar nao refaz o que ja' veio
    const lots = batchParagraphs(this.paras.filter((p) => !p.pt));
    if (!lots.length) {
      this.busy = false;
      this.abort = undefined;
      this.translateBtn.textContent = 'traduzir';
      this.statusEl.textContent = `capítulo traduzido (${this.paras.length} parágrafos)`;
      return;
    }
    let done = 0;
    let failed = 0;
    let lastError = '';
    this.setProgress(0, lots.length);
    this.statusEl.textContent = 'traduzindo...';

    const engine = this.engineFor();
    const key = this.cacheKey();
    const cache = this.translated.get(key) ?? new Map<number, string>();
    this.translated.set(key, cache);
    const run = async (lot: Para[], index: number): Promise<void> => {
      // o fim do trecho anterior acompanha o lote: sem ele cada lote comecava "do nada"
      const first = this.paras.indexOf(lot[0]!);
      const context = this.paras.slice(Math.max(0, first - CONTEXT_PARAS), first).map((p) => p.text.slice(-400));
      try {
        const res = await translate(
          {
            blocks: lot.map((p) => ({ id: p.id, text: p.text })),
            sourceLang: detail.origin,
            series: detail.title,
            chapter: chapter.number ?? chapter.title,
            page: index,
            engine,
            target: store.settings.targetLang,
            provider: store.settings.aiProvider,
            mode: 'prose',
            style: translateStyle(),
            context,
          },
          abort.signal,
        );
        if (gen !== this.gen || abort.signal.aborted) return;
        for (const t of res.translations) {
          if (!t.pt.trim()) continue;
          cache.set(t.id, t.pt);
          this.applyTranslation(t.id, t.pt);
        }
      } catch (err) {
        if (isAbortError(err) || abort.signal.aborted) return;
        failed++;
        lastError = humanizeError(err);
      } finally {
        done++;
        if (gen === this.gen) this.setProgress(done, lots.length);
      }
    };

    const queue = lots.map((lot, i) => () => run(lot, i));
    const workers = Array.from({ length: Math.min(PARALLEL, queue.length) }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        if (abort.signal.aborted || gen !== this.gen) return;
        await next();
      }
    });
    await Promise.all(workers);

    if (gen !== this.gen) return;
    this.busy = false;
    this.abort = undefined;
    this.translateBtn.textContent = 'traduzir';
    this.setProgress(0, 0);
    if (abort.signal.aborted) return;
    this.statusEl.textContent = failed
      ? `traduzido com ${failed} trecho(s) perdido(s)`
      : `capítulo traduzido (${this.paras.length} parágrafos)`;
    if (failed) toast(`parte do capítulo não traduziu: ${lastError}`, 'error');
  }

  private applyTranslation(id: number, pt: string): void {
    const para = this.paras.find((p) => p.id === id);
    if (!para || !pt.trim()) return;
    para.pt = pt;
    para.node.textContent = pt;
    para.node.classList.remove('is-original');
    para.node.classList.add('is-translated');
    para.node.title = 'clique para ver o original';
    para.src.textContent = para.text;
    para.row.classList.add('has-pair');
  }

  /** Clicar num paragrafo troca entre original e traducao — o equivalente ao balao do manga. */
  private toggleOriginal(id: number): void {
    // lado a lado o original ja' esta' na tela: trocar a coluna da traducao so' duplicaria o texto
    if (this.speaker) {
      // lendo em voz alta, o clique leva a leitura para o paragrafo
      const at = this.paras.findIndex((p) => p.id === id);
      if (at >= 0) this.startSpeech(at);
      return;
    }
    if (store.settings.bookBilingual) return;
    const para = this.paras.find((p) => p.id === id);
    if (!para?.pt) return;
    const showingOriginal = para.node.classList.toggle('is-original');
    para.node.textContent = showingOriginal ? para.text : para.pt;
  }

  private toggleBilingual(): void {
    const anchor = this.currentIndex();
    store.settings.bookBilingual = !store.settings.bookBilingual;
    persist();
    // de volta ao modo simples, nenhum paragrafo pode ficar preso mostrando o original
    for (const p of this.paras) {
      if (p.pt && p.node.classList.contains('is-original')) {
        p.node.classList.remove('is-original');
        p.node.textContent = p.pt;
      }
    }
    this.applyLook();
    // a altura de cada linha muda com a segunda coluna: sem reancorar, a leitura pulava de lugar
    this.scrollTo(anchor);
  }

  private cycleTheme(): void {
    const at = THEMES.findIndex(([id]) => id === store.settings.bookTheme);
    store.settings.bookTheme = THEMES[(at + 1) % THEMES.length]![0];
    persist();
    this.applyLook();
  }

  private toggleFont(): void {
    store.settings.bookFont = store.settings.bookFont === 'serif' ? 'sans' : 'serif';
    persist();
    this.applyLook();
  }

  private bumpFont(delta: number): void {
    store.settings.bookFontSize = Math.min(FONT_MAX, Math.max(FONT_MIN, store.settings.bookFontSize + delta));
    persist();
    this.applyLook();
  }

  /** Papel, letra e colunas: tudo que e' preferencia de leitura, aplicado de uma vez. */
  private applyLook(): void {
    const s = store.settings;
    this.article.style.fontSize = `${s.bookFontSize}px`;
    this.host.dataset['theme'] = s.bookTheme;
    this.host.dataset['font'] = s.bookFont;
    this.host.classList.toggle('is-bilingual', s.bookBilingual);
    this.bilingualBtn.classList.toggle('is-active', s.bookBilingual);
    this.bilingualBtn.setAttribute('aria-pressed', String(s.bookBilingual));
    const theme = THEMES.find(([id]) => id === s.bookTheme)?.[1] ?? 'escuro';
    this.themeBtn.textContent = `papel: ${theme}`;
    this.themeBtn.title = `Papel: ${theme} (clique para trocar)`;
    this.fontBtn.textContent = s.bookFont === 'serif' ? 'Aa serifa' : 'Aa sem serifa';
    this.fontBtn.title = 'Trocar a familia da letra';
  }

  /**
   * Motor, idioma e estilo. O livro lia essas preferencias do leitor de manga e
   * nao tinha onde troca-las: para traduzir um livro para outro idioma era
   * preciso abrir um manga antes.
   */
  private buildOptions(): void {
    const s = store.settings;
    const ai = s.translateMode !== 'ocr';
    const changed = (): void => {
      persist();
      this.resetTranslations();
      this.buildOptions();
    };
    const mode = (label: string, on: boolean, next: 'ocr' | 'ai', title: string): HTMLElement =>
      el(
        'button',
        {
          class: `ml-segmented-btn ${on ? 'is-active' : ''}`,
          'aria-pressed': String(on),
          title,
          onclick: () => {
            s.translateMode = next;
            changed();
          },
        },
        label,
      );
    const select = <T extends string>(id: string, label: string, value: T, options: [T, string][], set: (v: T) => void): HTMLElement[] => [
      el('label', { for: id }, label),
      el(
        'select',
        {
          id,
          class: 'ml-select ml-select-sm',
          onchange: (e: Event) => {
            set((e.target as HTMLSelectElement).value as T);
            changed();
          },
        },
        ...options.map(([v, text]) => el('option', { value: v, selected: v === value }, text)),
      ),
    ];
    const targets: [string, string][] = this.targets.length ? this.targets.map((t) => [t.id, t.name]) : [[s.targetLang, s.targetLang]];
    this.optionsEl.replaceChildren(
      el('span', { class: 'ml-popover-label' }, 'Tradução do livro'),
      el(
        'div',
        { class: 'ml-segmented' },
        mode('🌐 Tradutor Web', !ai, 'ocr', 'Google/MyMemory: sem chave e sem IA, traduz parágrafo a parágrafo'),
        mode('✨ IA (contexto)', ai, 'ai', 'O LLM traduz com o glossário da obra, o resumo do que veio antes e o estilo escolhido'),
      ),
      el(
        'div',
        { class: 'ml-style-grid' },
        ...select('ml-book-target', 'Traduzir para', s.targetLang, targets, (v) => {
          s.targetLang = v;
        }),
        ...(ai
          ? [
              ...select<Tone>('ml-book-tone', 'Tom', s.tone, [['natural', 'Natural'], ['literal', 'Literal (colada no original)'], ['localized', 'Localizada (adapta referências)']], (v) => {
                s.tone = v;
              }),
              ...select<Honorifics>('ml-book-honor', 'Honoríficos', s.honorifics, [['keep', 'Manter (-san, senpai)'], ['adapt', 'Adaptar (senhor, dona)']], (v) => {
                s.honorifics = v;
              }),
            ]
          : []),
      ),
      el(
        'button',
        {
          class: `ml-btn ml-btn-sm ${s.autoTranslate ? 'is-active' : ''}`,
          'aria-pressed': String(s.autoTranslate),
          title: 'Começa a traduzir assim que o capítulo abre',
          onclick: () => {
            s.autoTranslate = !s.autoTranslate;
            persist();
            this.buildOptions();
          },
        },
        s.autoTranslate ? '⚡ Traduzir ao abrir (ligado)' : '⚡ Traduzir ao abrir',
      ),
      ...(ai ? [] : [el('span', { class: 'ml-popover-hint' }, 'Glossário, tom e honoríficos só valem no modo IA.')]),
    );
  }

  /**
   * Motor, idioma ou estilo mudaram: o que esta' na tela foi feito com a escolha
   * antiga. Volta ao original e reaproveita o que ja' existir para a escolha nova.
   */
  private resetTranslations(): void {
    this.cancel();
    for (const p of this.paras) {
      p.pt = undefined;
      p.node.textContent = p.text;
      p.node.classList.remove('is-translated', 'is-original');
      p.node.removeAttribute('title');
      p.row.classList.remove('has-pair');
    }
    const known = this.translated.get(this.cacheKey());
    if (known) for (const [id, pt] of known) this.applyTranslation(id, pt);
    this.statusEl.textContent = known?.size ? `capítulo traduzido (${this.paras.length} parágrafos)` : `${this.paras.length} parágrafos`;
  }

  private showGlossary(): void {
    if (!this.detail) return;
    openGlossary(this.detail.title, store.settings.targetLang, { usesAi: this.engineFor() === 'llm' }, () => {
      // o glossario mudou: o que ja' foi traduzido usou os nomes antigos. O texto fica na
      // tela ate' a nova traducao chegar, mas todo paragrafo volta para a fila
      this.translated.delete(this.cacheKey());
      for (const p of this.paras) p.pt = undefined;
      if (this.engineFor() === 'llm') toast('glossário atualizado — aperte traduzir para aplicar os termos');
    });
  }

  private async loadTtsEngines(): Promise<void> {
    try {
      this.ttsEngines = await getTtsEngines();
    } catch {
      /* sem servidor: o painel mostra so' a voz do sistema */
    }
  }

  private toggleSpeech(): void {
    if (this.speaker) {
      this.speakOnOpen = false;
      this.stopSpeech();
      this.statusEl.textContent = 'leitura em voz alta parada';
      return;
    }
    this.startSpeech(this.currentIndex());
  }

  /**
   * Le do paragrafo `from` ate' o fim do capitulo e segue para o proximo. Fala o
   * que esta' na tela: a traducao quando ja' veio, senao o original.
   */
  private startSpeech(from: number): void {
    this.stopSpeech();
    if (!this.paras.length || !this.detail) return;
    const s = store.settings;
    const origin = this.detail.origin && this.detail.origin !== 'unknown' ? this.detail.origin : undefined;
    const items = this.paras.slice(from).map((p, i) => ({
      index: from + i,
      text: p.pt ?? p.text,
      lang: p.pt ? s.targetLang : origin,
    }));
    const speaker = new Speaker({
      engine: s.ttsEngine,
      voice: s.ttsVoice,
      rate: s.ttsRate,
      onPara: (index) => this.markSpeaking(index),
      onEnd: () => {
        if (this.speaker !== speaker) return;
        this.stopSpeech();
        const list = this.detail?.chapters ?? [];
        const at = list.findIndex((c) => c.id === this.chapter?.id);
        if (list[at + 1]) {
          this.speakOnOpen = true;
          this.goChapter(1);
        } else this.statusEl.textContent = 'fim do livro';
      },
      onError: (message) => {
        if (this.speaker !== speaker) return;
        this.stopSpeech();
        toast(`leitura em voz alta falhou: ${message}`, 'error');
      },
      onFallback: (message) => toast(`${message} — lendo com a voz do sistema`, 'error'),
    });
    this.speaker = speaker;
    this.speakBtn.textContent = '⏹ parar';
    this.speakBtn.classList.add('is-active');
    this.speakBtn.setAttribute('aria-pressed', 'true');
    this.statusEl.textContent = 'lendo em voz alta...';
    speaker.start(items);
  }

  private stopSpeech(): void {
    this.speaker?.stop();
    this.speaker = undefined;
    this.markSpeaking(-1);
    this.speakBtn.textContent = '🔊 ouvir';
    this.speakBtn.classList.remove('is-active');
    this.speakBtn.setAttribute('aria-pressed', 'false');
  }

  private markSpeaking(index: number): void {
    this.paras[this.speakingIndex]?.row.classList.remove('is-speaking');
    this.speakingIndex = index;
    const row = this.paras[index]?.row;
    if (!row) return;
    row.classList.add('is-speaking');
    row.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  /** Painel de voz: motor, voz, velocidade e, para SaaS, a chave de API. */
  private buildTtsOptions(): void {
    const s = store.settings;
    const engines: TtsEngineInfo[] = this.ttsEngines.length
      ? this.ttsEngines
      : [{ id: 'browser', name: 'Voz do sistema (navegador)', local: true, needsKey: false, hasKey: false, ready: true, voices: [], baseUrl: '', voice: '', model: '', region: '' }];
    const current = engines.find((e) => e.id === s.ttsEngine) ?? engines[0]!;
    const restart = (): void => {
      persist();
      if (this.speaker) this.startSpeech(Math.max(0, this.speakingIndex));
    };
    const option = (e: TtsEngineInfo): HTMLOptionElement =>
      el('option', { value: e.id, selected: e.id === current.id }, `${e.name}${e.needsKey && !e.hasKey ? ' — sem chave' : ''}`);
    const engineSelect = el(
      'select',
      {
        id: 'ml-tts-engine',
        class: 'ml-select ml-select-sm',
        onchange: (ev: Event) => {
          s.ttsEngine = (ev.target as HTMLSelectElement).value as TtsEngineId;
          s.ttsVoice = '';
          restart();
          this.buildTtsOptions();
        },
      },
      el('optgroup', { label: 'Local (sem chave)' }, ...engines.filter((e) => e.local).map(option)),
      el('optgroup', { label: 'Nuvem (chave de API)' }, ...engines.filter((e) => !e.local).map(option)),
    );
    const voices: [string, string][] =
      current.id === 'browser'
        ? systemVoices(s.targetLang).map((v) => [v.voiceURI, `${v.name} (${v.lang})`])
        : current.voices.map((v) => [v.id, v.name]);
    const voiceSelect = el(
      'select',
      {
        id: 'ml-tts-voice',
        class: 'ml-select ml-select-sm',
        onchange: (ev: Event) => {
          s.ttsVoice = (ev.target as HTMLSelectElement).value;
          restart();
        },
      },
      el('option', { value: '', selected: !s.ttsVoice }, current.voice ? `padrão (${current.voice})` : 'padrão'),
      ...voices.map(([id, name]) => el('option', { value: id, selected: id === s.ttsVoice }, name)),
    );
    const rateSelect = el(
      'select',
      {
        id: 'ml-tts-rate',
        class: 'ml-select ml-select-sm',
        onchange: (ev: Event) => {
          s.ttsRate = Number((ev.target as HTMLSelectElement).value) || 1;
          restart();
        },
      },
      ...TTS_RATES.map(([v, label]) => el('option', { value: String(v), selected: v === s.ttsRate }, label)),
    );

    const fields: HTMLElement[] = [];
    const inputs: Record<string, HTMLInputElement> = {};
    const field = (key: string, label: string, value: string, attrs: Record<string, string> = {}): void => {
      const input = el('input', { id: `ml-tts-${key}`, class: 'ml-input', value, autocomplete: 'off', spellcheck: 'false', ...attrs });
      inputs[key] = input;
      fields.push(el('label', { for: input.id }, label), input);
    };
    const serverSide = current.id !== 'browser' && current.id !== 'azure' && current.id !== 'google' && current.id !== 'elevenlabs';
    if (serverSide) field('baseUrl', current.local ? 'Endereço do servidor' : 'URL da API', current.baseUrl);
    if (current.needsKey) field('apiKey', 'Chave de API', '', { type: 'password', placeholder: current.hasKey ? '•••••• (salva)' : 'cole a chave aqui' });
    if (current.id === 'azure') field('region', 'Região', current.region);
    if (current.id === 'openai' || current.id === 'elevenlabs') field('model', 'Modelo', current.model);
    const save = async (): Promise<void> => {
      const patch: Record<string, string> = {};
      for (const [k, input] of Object.entries(inputs)) if (k !== 'apiKey' || input.value) patch[k] = input.value;
      try {
        this.ttsEngines = await saveTtsConfig({ engine: current.id, ...patch });
        toast('configuração de voz salva');
        this.buildTtsOptions();
      } catch (err) {
        toast(`não consegui salvar: ${humanizeError(err)}`, 'error');
      }
    };

    const hint = current.local
      ? current.id === 'kokoro'
        ? 'Kokoro roda local (ex.: docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu:latest). Vozes PT-BR: pf_dora, pm_alex.'
        : current.id === 'piper'
          ? 'Piper roda local: pip install "piper-tts[http]", python -m piper.download_voices pt_BR-faber-medium e python -m piper.http_server -m pt_BR-faber-medium.'
          : 'Usa as vozes instaladas no sistema. Sem servidor e sem chave.'
      : 'O texto do capítulo vai para o serviço na nuvem e pode ter custo. A chave fica só neste computador.';

    this.ttsEl.replaceChildren(
      el('span', { class: 'ml-popover-label' }, 'Leitura em voz alta'),
      el(
        'div',
        { class: 'ml-style-grid' },
        el('label', { for: engineSelect.id }, 'Motor'),
        engineSelect,
        el('label', { for: voiceSelect.id }, 'Voz'),
        voiceSelect,
        el('label', { for: rateSelect.id }, 'Velocidade'),
        rateSelect,
        ...fields,
      ),
      ...(fields.length ? [el('button', { class: 'ml-btn ml-btn-sm ml-btn-action-primary', onclick: () => void save() }, 'salvar')] : []),
      el('span', { class: 'ml-popover-hint' }, hint),
      el('span', { class: 'ml-popover-hint' }, 'Le a tradução quando já existe; senão, o original. Se o motor local estiver fora, cai na voz do sistema.'),
    );
  }

  private scrollTo(index: number): void {
    const target = this.paras[index]?.row;
    if (target) target.scrollIntoView({ block: 'start' });
    else this.article.scrollTop = 0;
  }

  /** Primeiro paragrafo visivel — e' o "onde parei" do livro, equivalente a pagina. */
  private currentIndex(): number {
    const top = this.article.getBoundingClientRect().top;
    const found = this.paras.findIndex((p) => p.row.getBoundingClientRect().bottom > top);
    return Math.max(found, 0);
  }

  private paintReadProgress(): void {
    const max = this.article.scrollHeight - this.article.clientHeight;
    const pct = max > 0 ? Math.min(100, (this.article.scrollTop / max) * 100) : 0;
    this.readFill.style.transform = `scaleX(${pct / 100})`;
  }

  /** Chegou ao fim do texto: capitulo lido. Traduzir nao conta como ler. */
  private markReadAtEnd(): void {
    if (!this.detail || !this.chapter || !this.paras.length) return;
    const { scrollHeight, scrollTop, clientHeight } = this.article;
    if (clientHeight > 0 && scrollHeight - scrollTop - clientHeight < 24) markChapterRead(this.detail.provider, this.detail.id, this.chapter.id);
  }

  private scheduleSave(): void {
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.saveNow(), 400);
  }

  private saveNow(): void {
    if (!this.detail || !this.chapter || !this.paras.length) return;
    saveProgress({
      provider: this.detail.provider,
      seriesId: this.detail.id,
      chapterId: this.chapter.id,
      chapterLabel: this.chapter.title ?? this.chapter.number ?? '',
      page: this.currentIndex(),
      title: this.detail.title,
      cover: this.detail.cover,
      contentType: this.detail.contentType,
    });
  }

  private goChapter(step: number): void {
    if (!this.detail || !this.chapter) return;
    const list = this.detail.chapters;
    const at = list.findIndex((c) => c.id === this.chapter?.id);
    const next = list[at + step];
    if (!next) {
      toast(step > 0 ? 'último capítulo' : 'primeiro capítulo');
      return;
    }
    // seguir para o proximo e' ter terminado este, mesmo sem rolar ate' a ultima linha
    if (step > 0) markChapterRead(this.detail.provider, this.detail.id, this.chapter.id);
    this.switchTo(next);
  }

  private goToChapter(id: string): void {
    const next = this.detail?.chapters.find((c) => c.id === id);
    if (next && next.id !== this.chapter?.id) this.switchTo(next);
    // o select fica com o foco e engoliria as teclas do leitor
    this.host.focus({ preventScroll: true });
  }

  private switchTo(next: ChapterRef): void {
    if (!this.detail) return;
    this.saveNow();
    this.onChapterChange?.(this.detail, next);
    void this.open(this.detail, next, 0);
  }

  private onKey(e: KeyboardEvent): void {
    if (!this.isOpen || e.defaultPrevented) return;
    // digitando no sumario (ou em qualquer campo) as letras nao sao atalho
    const target = e.target as HTMLElement | null;
    if (e.key !== 'Escape' && target?.matches('select, input, textarea')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // Esc fecha uma camada por vez: com um popover aberto, o navegador fecha so' ele
    if (e.key === 'Escape') {
      if (this.host.querySelector(':popover-open')) return;
      e.preventDefault();
      this.close();
    } else if (e.key === 't' || e.key === 'T') {
      e.preventDefault();
      this.toggleTranslate();
    } else if (e.key === 'b' || e.key === 'B') {
      e.preventDefault();
      this.toggleBilingual();
    } else if (e.key === 'l' || e.key === 'L') {
      e.preventDefault();
      this.toggleSpeech();
    } else if (e.key === 'g' || e.key === 'G') {
      e.preventDefault();
      this.showGlossary();
    } else if (e.key === '?') {
      e.preventDefault();
      toggleShortcutHelp([BOOK_SHORTCUTS], this.host);
    } else if (e.key === '[') this.goChapter(-1);
    else if (e.key === ']') this.goChapter(1);
  }
}
