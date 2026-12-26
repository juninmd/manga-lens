import {
  getProviders,
  getSeries,
  getTags,
  search,
  type ContentType,
  type ProviderInfo,
  type SearchResponse,
  type SeriesCard,
  type TagInfo,
} from './api.ts';
import { AiDrawer } from './ai-drawer.ts';
import { plain } from '../shared/text.ts';
import { debounce, el, langLabel, plural, prefersReducedMotion, saveBlob, STATUS_LABEL, toast, trapTab, typeCover, TYPE_LABEL } from './ui.ts';
import { seriesHash } from './routes.ts';
import {
  bookmarks,
  exportStore,
  favorites,
  importStore,
  isFavorite,
  progressPercent,
  readCount,
  recentReads,
  toggleFavorite,
  updateStoredSeries,
} from './state.ts';

export interface Filters {
  q: string;
  providers: string[];
  langs: string[];
  origin: string[];
  type: string[];
  status: string[];
  demographic: string[];
  contentRating: string[];
  includeTags: string[];
  excludeTags: string[];
  yearFrom: string;
  yearTo: string;
  sort: string;
  order: string;
  page: number;
}

export const emptyFilters = (): Filters => ({
  q: '',
  providers: [],
  langs: [],
  origin: [],
  type: [],
  status: [],
  demographic: [],
  contentRating: ['safe', 'suggestive'],
  includeTags: [],
  excludeTags: [],
  yearFrom: '',
  yearTo: '',
  sort: '',
  order: '',
  page: 1,
});

const LANGS = ['pt-br', 'en', 'ja', 'es-la', 'es', 'fr', 'it', 'de', 'ru', 'id', 'ko', 'zh'];
const ORIGINS = [
  ['ja', 'Japonês (mangá)'],
  ['ko', 'Coreano (manhwa)'],
  ['zh', 'Chinês (manhua)'],
  ['en', 'Inglês (HQ/OEL)'],
];
const TYPES = [
  ['manga', 'Mangá'],
  ['manhwa', 'Manhwa'],
  ['manhua', 'Manhua'],
  ['comic', 'HQ / OEL'],
];
const STATUSES = ['ongoing', 'completed', 'hiatus', 'cancelled'];
const DEMOGRAPHICS = [
  ['shounen', 'Shounen'],
  ['shoujo', 'Shoujo'],
  ['seinen', 'Seinen'],
  ['josei', 'Josei'],
];
const RATINGS = [
  ['safe', 'Seguro'],
  ['suggestive', 'Sugestivo'],
  ['erotica', 'Erótico'],
  ['pornographic', 'Adulto'],
];
const TYPE_TABS: [ContentType, string][] = [
  ['manga', 'Mangá'],
  ['hq', 'HQ'],
  ['livro', 'Livro'],
];
const SEARCH_HINT: Record<ContentType, string> = {
  manga: 'Buscar mangá, manhwa, manhua...',
  hq: 'Buscar HQ, comic...',
  livro: 'Buscar livro por título ou autor...',
};
const SORTS = [
  ['', 'Relevância'],
  ['follows', 'Mais seguidos'],
  ['rating', 'Melhor nota'],
  ['latest', 'Atualizados agora'],
  ['title', 'Título A-Z'],
  ['year', 'Ano'],
];

const newBadge = (count: number): HTMLElement =>
  el('span', { class: 'ml-new-badge', title: 'capítulos novos desde a última visita' }, `+${count}`);

export interface CatalogHandlers {
  onOpenSeries: (provider: string, id: string) => void;
  onResume: (provider: string, seriesId: string) => void;
  onOpenBookmark: (provider: string, seriesId: string, chapterId: string, page: number) => void;
}

export class Catalog {
  private grid!: HTMLElement;
  private statusBar!: HTMLElement;
  private drawer!: HTMLElement;
  private drawerBackdrop!: HTMLElement;
  private providerModal!: HTMLElement;
  private ai = new AiDrawer({
    into: (overlay) => this.focusInto(overlay),
    restore: (fallback) => this.restoreFocus(fallback),
  });
  private providerBtn?: HTMLElement;
  private providerLabel?: HTMLElement;
  private filtersBtn?: HTMLElement;
  private favBtn?: HTMLElement;
  private searchInput!: HTMLInputElement;
  private sortSelect!: HTMLSelectElement;
  /** quem tinha o foco antes de um drawer/modal abrir — devolvido ao fechar */
  private lastFocus?: HTMLElement;
  /** ticket da busca em voo: resposta de uma busca antiga nao pode pintar por cima da nova */
  private seq = 0;
  private tagsLoading = false;
  private tagsSeq = 0;
  /** aba cujas tags ja' estao carregadas (ou carregando): abrir o filtro de novo nao repete a busca */
  private tagsFor?: ContentType;
  /** favoritos vivem no localStorage, nao na busca: viram uma listagem propria */
  private showFavorites = false;
  private providers: ProviderInfo[] = [];
  private tags: TagInfo[] = [];
  private typeTabs!: HTMLElement;
  /** cada aba (mangá/HQ/livro) mantém seu próprio filtro e paginação, sem misturar */
  private activeType: ContentType = 'manga';
  private filtersByType: Record<ContentType, Filters> = {
    manga: emptyFilters(),
    hq: emptyFilters(),
    livro: emptyFilters(),
  };
  get filters(): Filters {
    return this.filtersByType[this.activeType];
  }
  set filters(v: Filters) {
    this.filtersByType[this.activeType] = v;
  }
  private loading = false;
  private pending = false;
  private lastResponse?: SearchResponse;

  constructor(private handlers: CatalogHandlers) {}

  async mount(root: HTMLElement): Promise<void> {
    root.innerHTML = '';
    root.append(
      this.buildToolbar(),
      (this.typeTabs = this.buildTypeTabs()),
      el('div', { class: 'ml-ai-slot', id: 'ai-status-slot' }),
      this.buildDrawer(),
      this.drawerBackdrop,
      this.buildProviderModal(),
      this.ai.build(),
      this.ai.backdrop,
      (this.statusBar = el('div', { class: 'ml-status', role: 'status', 'aria-live': 'polite' })),
      (this.grid = el('div', { class: 'ml-grid', id: 'ml-grid' })),
    );

    this.providers = await getProviders().catch((e) => {
      toast(`falha ao listar fontes: ${e.message}`, 'error');
      return [];
    });
    this.renderTypeTabs();
    this.renderProviders();
    await this.run();

    // selo de capitulo novo: a aba de favoritos redesenha sem refazer busca
    window.addEventListener('ml:favorites-updated', () => {
      if (this.showFavorites) return this.renderFavorites();
      // home: so' troca o selo nos atalhos de favorito ja' na tela
      for (const f of favorites()) {
        const row = this.grid.querySelector<HTMLElement>(`[data-fav="${CSS.escape(`${f.provider}:${f.id}`)}"]`);
        if (!row) continue;
        row.querySelector('.ml-new-badge')?.remove();
        if (f.newChapters) row.append(newBadge(f.newChapters));
      }
    });

    // clique no aviso de "varias obras com capitulo novo": abre a aba de favoritos
    window.addEventListener('ml:show-favorites', () => {
      if (!this.showFavorites) this.favBtn?.click();
    });

    // painel de serie sem capitulos pede "buscar em outras fontes"
    window.addEventListener('ml:search', (e) => {
      const q = (e as CustomEvent<{ q?: string }>).detail?.q ?? '';
      if (this.showFavorites) this.favBtn?.click();
      this.filters.q = q;
      this.filters.providers = [];
      this.filters.page = 1;
      this.syncToolbar();
      this.renderProviders();
      void this.run();
    });

    // `capture`: leitor e painel de serie registram o keydown antes e fecham
    // sincronamente — sem captura, quando este listener rodava eles ja' tinham
    // sumido e o Esc fechava duas camadas de uma vez
    document.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Tab') {
          if (this.ai.isOpen) trapTab(e, this.ai.drawer);
          else if (this.providerModal.classList.contains('is-open')) trapTab(e, this.providerModal);
          else if (this.drawer.classList.contains('is-open')) trapTab(e, this.drawer);
          return;
        }
        if (e.key !== 'Escape') return;
        // leitor e painel de serie ficam por cima: o Esc deles nao pode fechar o que esta' atras
        if (document.body.classList.contains('is-reading') || document.querySelector('.ml-series.is-open')) return;
        // so' a camada mais alta fecha — um Esc, um overlay
        if (this.ai.isOpen) void this.ai.open(false);
        else if (this.providerModal.classList.contains('is-open')) this.openProviders(false);
        else if (this.drawer.classList.contains('is-open')) this.openDrawer(false);
        else return;
        e.stopImmediatePropagation();
      },
      { capture: true },
    );
  }

  /** Guarda o foco atual e leva o foco para o primeiro controle do overlay. */
  private focusInto(overlay: HTMLElement): void {
    this.lastFocus = (document.activeElement as HTMLElement | null) ?? undefined;
    overlay.querySelector<HTMLElement>('button, input, select, textarea')?.focus();
  }

  /** Devolve o foco a quem abriu o overlay (ou ao botao indicado). */
  private restoreFocus(fallback?: HTMLElement): void {
    const target = this.lastFocus?.isConnected ? this.lastFocus : fallback;
    this.lastFocus = undefined;
    target?.focus();
  }

  /**
   * Tags so' quando o filtro abre. Carregar no boot e a cada troca de aba disparava
   * um /api/tags por fonte (~90): a primeira busca disputava a fila com elas e a
   * aba demorava a responder justamente na primeira impressao.
   */
  private async loadTags(): Promise<void> {
    if (this.tagsFor === this.activeType) return;
    this.tagsFor = this.activeType;
    const online = this.providersOfType(this.activeType)
      .filter((p) => p.kind === 'online')
      .map((p) => p.id);
    // trocar de aba rapido deixava duas cargas em voo; a mais lenta gravava as tags da aba errada
    const ticket = ++this.tagsSeq;
    this.tagsLoading = true;
    this.renderTagPickers();
    const lists = await Promise.all(online.map((p) => getTags(p).catch(() => [] as TagInfo[])));
    if (ticket !== this.tagsSeq) return;
    // fonte que caiu devolve lista vazia: sem nenhuma tag, a proxima abertura tenta de novo
    if (lists.every((l) => !l.length)) this.tagsFor = undefined;
    const byName = new Map<string, TagInfo>();
    for (const list of lists) for (const t of list) byName.set(t.name.toLowerCase(), t);
    this.tags = [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
    this.tagsLoading = false;
    this.renderTagPickers();
  }

  // ---------- toolbar ----------

  private buildToolbar(): HTMLElement {
    // debounce proprio (nao o de ui.ts) para o Enter poder cancelar o disparo pendente
    let typing: number | undefined;
    const applyQuery = (value: string): void => {
      clearTimeout(typing);
      typing = undefined;
      this.filters.q = value;
      this.filters.page = 1;
      void this.run();
    };
    this.searchInput = el('input', {
      class: 'ml-search',
      type: 'search',
      placeholder: SEARCH_HINT[this.activeType],
      'aria-label': 'Buscar no catálogo',
      enterkeyhint: 'search',
      autocomplete: 'off',
      spellcheck: 'false',
      value: this.filters.q,
      oninput: (e: Event) => {
        clearTimeout(typing);
        typing = window.setTimeout(() => applyQuery((e.target as HTMLInputElement).value), 420);
      },
      onkeydown: (e: KeyboardEvent) => {
        if (e.key === 'Enter') applyQuery((e.target as HTMLInputElement).value);
      },
    });

    this.sortSelect = el(
      'select',
      {
        class: 'ml-select',
        'aria-label': 'Ordenar por',
        onchange: (e: Event) => {
          this.filters.sort = (e.target as HTMLSelectElement).value;
          this.filters.page = 1;
          void this.run();
        },
      },
      ...SORTS.map(([v, label]) => el('option', { value: v! }, label!)),
    );

    return el(
      'header',
      { class: 'ml-toolbar' },
      el('div', { class: 'ml-brand' }, el('span', { class: 'ml-logo' }, '◧'), 'MangaLens'),
      this.searchInput,
      this.sortSelect,
      (this.filtersBtn = el(
        'button',
        {
          class: 'ml-btn',
          'data-act': 'filters',
          'aria-label': 'Abrir filtros',
          'aria-expanded': 'false',
          onclick: () => this.openDrawer(!this.drawer.classList.contains('is-open')),
        },
        '☰ ',
        el('span', { class: 'ml-btn-label' }, 'Filtros'),
      )),
      (this.providerBtn = el(
        'button',
        { class: 'ml-btn', 'data-act': 'sources', 'aria-label': 'Escolher fontes', onclick: () => this.openProviders(true) },
        '⊞ ',
        (this.providerLabel = el('span', { class: 'ml-btn-label' }, 'Fontes')),
      )),
      el(
        'button',
        {
          class: 'ml-btn ml-btn-ai-config',
          'data-act': 'ai',
          title: 'Configurar IA (Ollama, OpenRouter, OpenAI)',
          'aria-label': 'Configurar IA',
          onclick: () => void this.openAiDrawer(true),
        },
        '🤖 ',
        el('span', { class: 'ml-btn-label' }, 'IA'),
      ),
      el(
        'button',
        {
          // acao rara: no celular sai da barra (CSS esconde `.ml-btn-rare`)
          class: 'ml-btn ml-btn-rare',
          'data-act': 'backup',
          title: 'Baixar um arquivo com favoritos, progresso, marcadores e capítulos lidos',
          'aria-label': 'Baixar backup',
          onclick: () => this.exportBackup(),
        },
        '⭳ ',
        el('span', { class: 'ml-btn-label' }, 'Backup'),
      ),
      this.buildImportBackupInput(),
      (this.favBtn = el(
        'button',
        {
          class: 'ml-btn',
          'data-act': 'fav',
          title: 'mostrar só os favoritos',
          'aria-pressed': 'false',
          onclick: () => {
            this.showFavorites = !this.showFavorites;
            this.favBtn?.classList.toggle('is-on', this.showFavorites);
            this.favBtn?.setAttribute('aria-pressed', String(this.showFavorites));
            void this.run();
          },
        },
        '★ ',
        el('span', { class: 'ml-btn-label' }, 'Favoritos'),
      )),
    );
  }

  /** Baixa favoritos/progresso/marcadores/lidos como um `.json` — para levar pra outra maquina. */
  private exportBackup(): void {
    saveBlob(new Blob([exportStore()], { type: 'application/json' }), `manga-lens-backup-${Date.now()}.json`);
    toast('Backup baixado');
  }

  /** Input de arquivo escondido pro botao "Importar backup" — evita reinventar file picker. */
  private buildImportBackupInput(): HTMLElement {
    const input = el('input', {
      type: 'file',
      accept: 'application/json',
      style: { display: 'none' },
      onchange: async (e: Event) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        (e.target as HTMLInputElement).value = '';
        if (!file) return;
        // substitui o estado inteiro e recarrega: nao ha' desfazer
        if (!confirm('Substituir favoritos, progresso, marcadores e capítulos lidos atuais pelo backup?')) return;
        const result = importStore(await file.text());
        if (result.ok) {
          toast('Backup importado — recarregando...');
          setTimeout(() => location.reload(), 600);
        } else {
          toast(`Backup inválido: ${result.error}`, 'error');
        }
      },
    });
    return el(
      'label',
      {
        class: 'ml-btn ml-btn-rare',
        'data-act': 'import',
        title: 'Restaurar favoritos, progresso, marcadores e capítulos lidos de um backup',
        'aria-label': 'Importar backup',
      },
      '⭱ ',
      el('span', { class: 'ml-btn-label' }, 'Importar'),
      input,
    );
  }

  private providersOfType(type: ContentType): ProviderInfo[] {
    return this.providers.filter((p) => p.contentType === type || p.mixed);
  }

  /**
   * Item guardado (favorito, progresso, marcador) pertence a' aba ativa? A obra decide: a
   * biblioteca local mistura os tres tipos. Entrada antiga, sem tipo, cai no do provider;
   * provider desconhecido (ex. antes dos providers carregarem) entra — nunca some da tela.
   */
  private isActiveType(saved: { provider: string; contentType?: ContentType }): boolean {
    const type = saved.contentType ?? this.providers.find((x) => x.id === saved.provider)?.contentType;
    return !type || type === this.activeType;
  }

  /** Barra de abas Mangá/HQ/Livro — cada uma e' um catalogo independente. */
  private buildTypeTabs(): HTMLElement {
    const order = TYPE_TABS.map(([type]) => type);
    const move = (type: ContentType, e: KeyboardEvent): void => {
      const at = order.indexOf(type);
      const next =
        e.key === 'ArrowRight' || e.key === 'ArrowDown'
          ? order[(at + 1) % order.length]
          : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
            ? order[(at - 1 + order.length) % order.length]
            : e.key === 'Home'
              ? order[0]
              : e.key === 'End'
                ? order[order.length - 1]
                : undefined;
      if (!next) return;
      e.preventDefault();
      this.switchType(next);
      this.typeTabs.querySelector<HTMLElement>(`[data-type="${next}"]`)?.focus();
    };
    return el(
      'div',
      { class: 'ml-typetabs', role: 'tablist', 'aria-label': 'Tipo de conteúdo' },
      ...TYPE_TABS.map(([type, label]) =>
        el(
          'button',
          {
            class: `ml-typetab ml-typetab-${type}`,
            type: 'button',
            role: 'tab',
            'data-type': type,
            'aria-controls': 'ml-grid',
            onkeydown: (e: KeyboardEvent) => move(type, e),
            onclick: () => this.switchType(type),
          },
          label,
        ),
      ),
    );
  }

  private renderTypeTabs(): void {
    for (const btn of this.typeTabs.children) {
      const on = (btn as HTMLElement).dataset['type'] === this.activeType;
      (btn as HTMLElement).classList.toggle('is-on', on);
      btn.setAttribute('aria-selected', String(on));
      (btn as HTMLElement).tabIndex = on ? 0 : -1;
    }
  }

  /** Caixa de busca e ordenacao sao uma so' para todas as abas: refletem o filtro ativo. */
  private syncToolbar(): void {
    this.searchInput.value = this.filters.q;
    this.sortSelect.value = this.filters.sort;
    // na aba Livro a busca tambem acha por autor: o convite da caixa diz o que cabe ali
    this.searchInput.placeholder = SEARCH_HINT[this.activeType];
  }

  private switchType(type: ContentType): void {
    if (this.activeType === type) return;
    this.activeType = type;
    this.renderTypeTabs();
    this.syncToolbar();
    this.renderProviders();
    this.rebuildDrawer();
    // filtro aberto na troca de aba: as tags da aba nova entram ja'
    if (this.drawer.classList.contains('is-open')) void this.loadTags();
    void this.run();
  }

  /** Quantas fontes estao valendo agora — lista vazia significa "todas [do tipo ativo]". */
  private activeProviders(): string[] {
    const pool = this.providersOfType(this.activeType).map((p) => p.id);
    const chosen = this.filters.providers.length
      ? this.filters.providers.filter((id) => pool.includes(id))
      : pool;
    return chosen.length ? chosen : pool;
  }

  private openProviders(open: boolean): void {
    this.providerModal.classList.toggle('is-open', open);
    if (open) this.focusInto(this.providerModal);
    else this.restoreFocus(this.providerBtn);
  }

  private openDrawer(open: boolean): void {
    this.drawer.classList.toggle('is-open', open);
    this.drawerBackdrop.classList.toggle('is-open', open);
    this.drawerBackdrop.hidden = !open;
    this.filtersBtn?.setAttribute('aria-expanded', String(open));
    if (open) void this.loadTags();
    if (open) this.focusInto(this.drawer);
    else this.restoreFocus(this.filtersBtn);
  }

  /**
   * Fontes em modal proprio: como chip na toolbar, a lista crescia junto com os
   * providers e empurrava a busca para fora da barra. Aqui cabe o que o chip nao
   * mostrava — o tipo de cada fonte e quais filtros ela aplica no servidor.
   */
  private buildProviderModal(): HTMLElement {
    this.providerModal = el(
      'div',
      {
        class: 'ml-modal',
        // clicar no fundo fecha; clique dentro do cartao nao pode vazar para ca'
        onclick: (e: Event) => {
          if (e.target === this.providerModal) this.openProviders(false);
        },
      },
      el(
        'div',
        { class: 'ml-modal-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Fontes' },
        el(
          'div',
          { class: 'ml-modal-head' },
          el('strong', {}, 'Fontes'),
          el(
            'button',
            {
              class: 'ml-btn ml-btn-sm ml-btn-ghost',
              onclick: () => {
                this.filters.providers = [];
                this.filters.page = 1;
                this.renderProviders();
                void this.run();
              },
            },
            'Todas',
          ),
          el(
            'button',
            { class: 'ml-btn ml-btn-ghost', 'aria-label': 'Fechar fontes', onclick: () => this.openProviders(false) },
            '✕',
          ),
        ),
        el('div', { class: 'ml-modal-body', id: 'provider-list' }),
      ),
    );
    return this.providerModal;
  }

  private syncProviderBtn(): void {
    const pool = this.providersOfType(this.activeType);
    const active = this.activeProviders().length;
    if (!this.providerBtn) return;
    const todas = active === pool.length;
    // so' o rotulo muda: o icone antes dele e' o que sobra na tela estreita
    if (this.providerLabel) this.providerLabel.textContent = todas ? 'Fontes' : `Fontes (${active}/${pool.length})`;
    this.providerBtn.title = todas ? 'todas as fontes' : `${active} de ${pool.length} fontes selecionadas`;
    this.providerBtn.classList.toggle('is-on', !todas);
  }

  /** marcar quatro fontes seguidas nao pode virar quatro buscas: junta os cliques */
  private runAfterSourceToggle = debounce(() => void this.run(), 400);

  private renderProviders(): void {
    const pool = this.providersOfType(this.activeType);
    const active = new Set(this.activeProviders());
    this.syncProviderBtn();

    const host = this.providerModal?.querySelector('#provider-list');
    if (!host) return;
    host.innerHTML = '';

    for (const p of pool) {
      const on = active.has(p.id);
      const mark = el('span', { class: 'ml-source-mark' }, on ? '✓' : '');
      host.append(
        el(
          'button',
          {
            class: `ml-source ${on ? 'is-on' : ''}`,
            'aria-pressed': String(on),
            onclick: (e: Event) => {
              const set = new Set(this.activeProviders());
              if (set.has(p.id)) set.delete(p.id);
              else set.add(p.id);
              // nenhuma marcada nao pode virar busca vazia: volta a valer todas
              if (!set.size) this.filters.providers = [];
              else this.filters.providers = set.size === pool.length ? [] : [...set];
              this.filters.page = 1;
              // so' o botao clicado muda: reconstruir a lista jogava o scroll do modal ao topo
              const nowOn = this.activeProviders().includes(p.id);
              const btn = e.currentTarget as HTMLElement;
              btn.classList.toggle('is-on', nowOn);
              btn.setAttribute('aria-pressed', String(nowOn));
              mark.textContent = nowOn ? '✓' : '';
              // "nenhuma" virou "todas": as outras tambem acendem
              if (!set.size) this.renderProviders();
              this.syncProviderBtn();
              this.runAfterSourceToggle();
            },
          },
          mark,
          el(
            'span',
            { class: 'ml-source-text' },
            el('strong', {}, p.name),
            el(
              'small',
              {},
              `${p.kind === 'local' ? 'biblioteca local' : 'online'} · filtra no servidor: ${
                p.supports.length ? p.supports.join(', ') : 'nada'
              }`,
            ),
          ),
        ),
      );
    }
    // sem LOCAL_LIBRARY o provider local nem aparece: o recurso ficava invisivel
    if (!pool.some((p) => p.kind === 'local') && !this.providers.some((p) => p.kind === 'local')) {
      host.append(
        el(
          'p',
          { class: 'ml-field-hint' },
          'Biblioteca local (CBZ/pastas): desativada. Defina LOCAL_LIBRARY=<pasta> no ambiente do servidor e reinicie para ler arquivos do computador.',
        ),
      );
    }
  }

  // ---------- filtros ----------

  private multi(label: string, options: [string, string][], key: keyof Filters): HTMLElement {
    return el(
      'div',
      { class: 'ml-field', role: 'group', 'aria-label': label },
      el('span', { class: 'ml-field-label' }, label),
      el(
        'div',
        { class: 'ml-chips' },
        ...options.map(([value, text]) => this.filterChip(key, value, text)),
      ),
    );
  }

  /** Chip que liga/desliga `value` numa lista do filtro e refaz a busca. */
  private filterChip(key: keyof Filters, value: string, text: string): HTMLElement {
    const isOn = (): boolean => (this.filters[key] as string[]).includes(value);
    return this.chip(text, isOn, () => {
      const list = this.filters[key] as string[];
      if (isOn()) list.splice(list.indexOf(value), 1);
      else list.push(value);
    });
  }

  private chip(text: string, isOn: () => boolean, toggle: () => void): HTMLElement {
    return el(
      'button',
      {
        class: `ml-chip ${isOn() ? 'is-on' : ''}`,
        'aria-pressed': String(isOn()),
        onclick: (e: Event) => {
          toggle();
          const chip = e.currentTarget as HTMLElement;
          chip.classList.toggle('is-on', isOn());
          chip.setAttribute('aria-pressed', String(isOn()));
          this.filters.page = 1;
          void this.run();
        },
      },
      text,
    );
  }

  private chooseOrder(order: 'asc' | 'desc', clicked: HTMLElement): void {
    const current = this.filters.order === 'asc' ? 'asc' : 'desc';
    if (current === order) return;
    this.filters.order = order;
    this.filters.page = 1;
    const host = clicked.closest<HTMLElement>('.ml-order-segmented');
    for (const btn of host?.querySelectorAll<HTMLButtonElement>('button[data-order]') ?? []) {
      const on = btn.dataset['order'] === order;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    void this.run();
  }

  private buildDrawer(): HTMLElement {
    this.drawerBackdrop = el('div', {
      class: 'ml-drawer-backdrop',
      hidden: true,
      onclick: () => this.openDrawer(false),
    });
    this.drawer = el(
      'aside',
      { class: 'ml-drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Filtro completo' },
      el(
        'div',
        { class: 'ml-drawer-head' },
        el('strong', {}, 'Filtro completo'),
        el(
          'button',
          {
            class: 'ml-btn ml-btn-ghost',
            onclick: () => this.clearFilters(),
          },
          'Limpar',
        ),
        el(
          'button',
          { class: 'ml-btn ml-btn-ghost', 'aria-label': 'Fechar filtros', onclick: () => this.openDrawer(false) },
          '✕',
        ),
      ),
      el('div', { class: 'ml-drawer-body' }),
    );
    this.rebuildDrawer();
    return this.drawer;
  }

  private rebuildDrawer(): void {
    const body = this.drawer.querySelector('.ml-drawer-body');
    if (!body) return;
    body.innerHTML = '';
    body.append(
      this.multi(
        'Idioma da tradução',
        LANGS.map((l) => [l, langLabel(l)] as [string, string]),
        'langs',
      ),
      this.multi('Idioma original', ORIGINS as [string, string][], 'origin'),
      this.multi('Tipo', TYPES as [string, string][], 'type'),
      this.multi(
        'Status',
        STATUSES.map((s) => [s, STATUS_LABEL[s] ?? s] as [string, string]),
        'status',
      ),
      this.multi('Demografia', DEMOGRAPHICS as [string, string][], 'demographic'),
      this.multi('Classificação', RATINGS as [string, string][], 'contentRating'),
      el(
        'div',
        { class: 'ml-field ml-field-row', role: 'group', 'aria-label': 'Ano' },
        el('span', { class: 'ml-field-label' }, 'Ano'),
        this.yearInput('yearFrom', 'de'),
        this.yearInput('yearTo', 'até'),
      ),
      el(
        'div',
        { class: 'ml-field', role: 'group', 'aria-label': 'Ordem' },
        el('span', { class: 'ml-field-label' }, 'Ordem'),
        el(
          'div',
          { class: 'ml-segmented ml-order-segmented', role: 'group', 'aria-label': 'Direção da ordenação' },
          ...(
            [
              ['desc', 'Decrescente'],
              ['asc', 'Crescente'],
            ] as const
          ).map(([value, text]) => {
            const on = (this.filters.order === 'asc' ? 'asc' : 'desc') === value;
            return el(
              'button',
              {
                class: `ml-segmented-btn ${on ? 'is-active' : ''}`,
                type: 'button',
                'data-order': value,
                'aria-pressed': String(on),
                onclick: (e: Event) => this.chooseOrder(value, e.currentTarget as HTMLElement),
              },
              text,
            );
          }),
        ),
      ),
      el('div', { class: 'ml-field', id: 'tags-include', role: 'group', 'aria-label': 'Incluir tags' }),
      el('div', { class: 'ml-field', id: 'tags-exclude', role: 'group', 'aria-label': 'Excluir tags' }),
    );
    this.renderTagPickers();
  }

  private yearInput(key: 'yearFrom' | 'yearTo', placeholder: string): HTMLElement {
    return el('input', {
      class: 'ml-input',
      type: 'number',
      inputmode: 'numeric',
      placeholder,
      'aria-label': `Ano: ${placeholder}`,
      value: this.filters[key],
      oninput: debounce((e: Event) => {
        this.filters[key] = (e.target as HTMLInputElement).value;
        this.filters.page = 1;
        void this.run();
      }, 500),
    });
  }

  private renderTagPickers(): void {
    for (const [id, key, label] of [
      ['#tags-include', 'includeTags', 'Incluir tags'],
      ['#tags-exclude', 'excludeTags', 'Excluir tags'],
    ] as const) {
      const host = this.drawer.querySelector(id);
      if (!host) continue;
      host.innerHTML = '';
      const chips = el('div', { class: 'ml-chips ml-chips-scroll' });
      const filterInput = el('input', {
        class: 'ml-input',
        placeholder: 'filtrar tags...',
        'aria-label': `${label}: filtrar`,
        oninput: (e: Event) => {
          const term = plain((e.target as HTMLInputElement).value.trim());
          for (const c of chips.children) {
            (c as HTMLElement).hidden = Boolean(term) && !plain(c.textContent ?? '').includes(term);
          }
        },
      });
      chips.append(...this.tags.map((t) => this.filterChip(key, t.name, t.name)));
      // sem isso o campo aparecia vazio e nao dava para saber se ainda vinha algo
      if (!this.tags.length) {
        chips.append(
          el('small', { class: 'ml-field-hint' }, this.tagsLoading ? 'carregando tags...' : 'esta fonte não expõe tags'),
        );
      }
      host.append(el('span', { class: 'ml-field-label' }, label), filterInput, chips);
    }
  }

  // ---------- busca ----------

  /** Nenhum filtro alem do padrao (paginacao nao conta). */
  private isDefaultFilters(): boolean {
    const base = emptyFilters();
    const norm = (v: unknown): string => (Array.isArray(v) ? [...v].sort().join(',') : String(v));
    return (Object.keys(base) as (keyof Filters)[]).every((k) => {
      if (k === 'page') return true;
      // o chip de ordem alterna asc/desc e nunca volta a '': desc e' o padrao
      if (k === 'order') return this.filters.order === '' || this.filters.order === 'desc';
      return norm(this.filters[k]) === norm(base[k]);
    });
  }

  toParams(): URLSearchParams {
    const f = this.filters;
    const p = new URLSearchParams();
    const put = (k: string, v: string | number | string[]): void => {
      const s = Array.isArray(v) ? v.join(',') : String(v);
      if (s) p.set(k, s);
    };
    put('q', f.q);
    put('contentType', this.activeType);
    put('providers', f.providers);
    put('langs', f.langs);
    put('origin', f.origin);
    put('type', f.type);
    put('status', f.status);
    put('demographic', f.demographic);
    put('contentRating', f.contentRating);
    put('includeTags', f.includeTags);
    put('excludeTags', f.excludeTags);
    put('yearFrom', f.yearFrom);
    put('yearTo', f.yearTo);
    put('sort', f.sort);
    put('order', f.order);
    put('page', f.page);
    return p;
  }

  async run(): Promise<void> {
    // favorito nao vem da busca: ele vive no localStorage e pode nem estar no
    // resultado atual, entao filtrar a resposta deixaria a lista incompleta.
    // Vem antes do `loading`: a lista e' local, nao precisa esperar busca nenhuma.
    if (this.showFavorites) {
      // uma busca em voo nao pode pintar por cima dos favoritos quando voltar
      this.seq++;
      this.pending = false;
      this.renderFavorites();
      return;
    }
    // Sem a repescagem, um filtro clicado durante a busca em voo era simplesmente perdido.
    if (this.loading) {
      this.pending = true;
      return;
    }

    this.loading = true;
    const ticket = ++this.seq;
    // resultado anterior fica visivel (so' esmaece) — sem o susto do grid vazio
    // toda vez que um filtro e' clicado
    this.grid.classList.add('is-loading');
    this.grid.setAttribute('aria-busy', 'true');
    this.statusBar.innerHTML = '';
    const q = this.filters.q.trim();
    this.statusBar.append(
      el('div', { class: 'ml-spinner ml-spinner-sm', 'aria-hidden': 'true' }),
      el('span', {}, q ? `buscando "${q}"...` : 'buscando...'),
    );
    try {
      const res = await search(this.toParams());
      // aba/filtro mudou enquanto esperava (`pending`) ou favoritos entraram na
      // frente (`seq`): a resposta e' de outra busca, o `finally` refaz a certa
      if (ticket !== this.seq || this.pending) return;
      this.lastResponse = res;
      this.render(res);
    } catch (err) {
      if (ticket !== this.seq || this.pending) return;
      this.statusBar.innerHTML = '';
      this.statusBar.append(
        el('span', { class: 'ml-status-error' }, `erro na busca: ${(err as Error).message}`),
        el('button', { class: 'ml-btn ml-btn-sm', onclick: () => void this.run() }, 'tentar de novo'),
      );
    } finally {
      this.loading = false;
      this.grid.classList.remove('is-loading');
      this.grid.removeAttribute('aria-busy');
      if (this.pending) {
        this.pending = false;
        void this.run();
      }
    }
  }

  private clearFilters(): void {
    this.filters = emptyFilters();
    this.syncToolbar();
    this.rebuildDrawer();
    this.renderProviders();
    void this.run();
  }

  /** Grade vazia sem explicacao parecia bug: diz o que houve e oferece a saida. */
  private emptyState(text: string, action?: { label: string; onclick: () => void }): HTMLElement {
    return el(
      'div',
      { class: 'ml-empty', role: 'status' },
      el('p', {}, text),
      action ? el('button', { class: 'ml-btn ml-btn-sm', onclick: action.onclick }, action.label) : null,
    );
  }

  /** Listagem dos favoritos, montada do proprio armazenamento local. */
  private renderFavorites(): void {
    const list = favorites().filter((f) => this.isActiveType(f));
    this.grid.removeAttribute('aria-busy');
    this.statusBar.innerHTML = '';
    this.statusBar.append(
      el('span', {}, list.length ? plural(list.length, 'favorito') : 'nenhum favorito ainda'),
    );

    this.grid.innerHTML = '';
    if (!list.length) {
      this.grid.append(
        this.emptyState('nenhum favorito ainda — toque na ★ de uma obra para ela aparecer aqui.', {
          label: 'ver o catálogo',
          onclick: () => this.favBtn?.click(),
        }),
      );
      return;
    }

    const cards = el('div', { class: 'ml-cards' });
    list.forEach((f, i) => {
      const card = this.card({ provider: f.provider, id: f.id, title: f.title, cover: f.cover, contentType: f.contentType } as SeriesCard, i === 0 ? 'high' : i < 6 ? 'auto' : 'lazy');
      if (f.newChapters) card.append(newBadge(f.newChapters));
      cards.append(card);
    });
    this.grid.append(cards);
  }

  /** Atalhos da home: continuar lendo, marcadores e favoritos da aba ativa. */
  private renderShelves(): void {
    const recent = recentReads((r) => this.isActiveType(r));
    const marks = bookmarks().filter((m) => this.isActiveType(m));
    const favs = favorites().filter((f) => this.isActiveType(f));
    const shelf = (heading: string, items: HTMLElement[]): void => {
      if (items.length) this.grid.append(el('h2', { class: 'ml-section' }, heading), el('div', { class: 'ml-row' }, ...items));
    };
    if (recent.length || marks.length || favs.length) {
      shelf(
        'Continuar lendo',
        recent.map((r) => {
          const pct = progressPercent(r.page, r.pages);
          const where = pct === null ? `pág. ${r.page + 1}` : `pág. ${r.page + 1}/${r.pages} · ${pct}%`;
          return this.shelfItem(
            { ...r, id: r.seriesId },
            `${r.chapterLabel} · ${where}`,
            `${r.title} — ${r.chapterLabel}, página ${r.page + 1}${r.pages ? ` de ${r.pages}` : ''}`,
            () => this.handlers.onResume(r.provider, r.seriesId),
            pct === null ? null : { percent: pct, label: `progresso de ${r.title}` },
          );
        }),
      );
      shelf(
        'Marcadores',
        marks.slice(0, 16).map((m) =>
          this.shelfItem({ ...m, id: m.seriesId }, `🔖 ${m.chapterLabel} · pág. ${m.page + 1}`, `${m.title} — ${m.chapterLabel}, página ${m.page + 1}`, () =>
            this.handlers.onOpenBookmark(m.provider, m.seriesId, m.chapterId, m.page),
          ),
        ),
      );
      shelf(
        'Favoritos',
        favs.slice(0, 16).map((f) => {
          const item = this.shelfItem(f, `★ ${f.provider}`, f.title, () => this.handlers.onOpenSeries(f.provider, f.id));
          item.dataset['fav'] = `${f.provider}:${f.id}`;
          if (f.newChapters) item.append(newBadge(f.newChapters));
          return item;
        }),
      );
    }
    this.grid.append(el('h2', { class: 'ml-section' }, 'Catálogo'));
  }

  /**
   * Destaque da home: banner largo com a chamada de leitura e uma colagem das
   * capas do acervo. Funciona sem estado salvo (so' o catalogo local) e sem
   * repetir a obra em destaque quando ha' um "continuar lendo".
   */
  private hero(res: SearchResponse): HTMLElement | null {
    if (!res.items.length) return null;
    const recent = recentReads((r) => this.isActiveType(r))[0];
    const covers: string[] = [];
    for (const item of res.items) {
      if (item.cover && !covers.includes(item.cover)) covers.push(item.cover);
      if (covers.length === 3) break;
    }
    const art = el(
      'div',
      { class: 'ml-hero-art', 'aria-hidden': 'true' },
      ...covers.map((src, i) =>
        el(
          'div',
          { class: `ml-hero-cover ml-hero-cover-${i + 1}` },
          el('img', {
            src,
            alt: '',
            loading: 'eager',
            decoding: i === 0 ? 'sync' : 'async',
            fetchpriority: i === 0 ? 'high' : 'auto',
            width: '600',
            height: '900',
          }),
        ),
      ),
    );
    const openRecent = (): void => {
      if (recent) this.handlers.onResume(recent.provider, recent.seriesId);
      else
        this.grid
          .querySelector<HTMLElement>('.ml-cards')
          ?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    };
    const sub = recent
      ? `${recent.title} · ${recent.chapterLabel} · página ${recent.page + 1}${recent.pages ? `/${recent.pages}` : ''}`
      : `${plural(res.items.length, 'obra', 'obras')} prontas para ler`;
    return el(
      'section',
      { class: 'ml-hero', 'aria-label': 'Destaque da biblioteca' },
      el(
        'div',
        { class: 'ml-hero-copy' },
        el('span', { class: 'ml-hero-kicker' }, el('i', { 'aria-hidden': 'true' }), 'Biblioteca local'),
        el('h1', { class: 'ml-hero-title' }, 'Só mais um capítulo.'),
        el('p', { class: 'ml-hero-sub' }, sub),
        el('button', { class: 'ml-hero-cta', type: 'button', onclick: openRecent }, recent ? 'Continuar lendo' : 'Explorar catálogo', el('span', { 'aria-hidden': 'true' }, '→')),
      ),
      art,
    );
  }

  private shelfItem(
    saved: { provider: string; id: string; title: string; cover?: string },
    note: string,
    title: string,
    onclick: () => void,
    progress?: { percent: number; label: string } | null,
  ): HTMLElement {
    return el(
      'button',
      { class: 'ml-resume', title, onclick },
      this.storedCover(saved.provider, saved.id, saved.cover, saved.title),
      el('span', {}, saved.title),
      el('small', {}, note),
      progress
        ? el(
            'div',
            {
              class: 'ml-progress ml-resume-progress',
              role: 'progressbar',
              'aria-label': progress.label,
              'aria-valuemin': '0',
              'aria-valuemax': '100',
              'aria-valuenow': String(progress.percent),
              'aria-valuetext': `${progress.percent}%`,
            },
            el('div', { class: 'ml-progress-fill', style: { transform: `scaleX(${progress.percent / 100})` } }),
          )
        : null,
    );
  }

  private render(res: SearchResponse): void {
    const entries = Object.entries(res.perProvider);
    const counts = entries.map(([k, v]) => `${k}: ${v}`).join(' · ');
    // so' quem trouxe algo aparece no texto; as zeradas viviam empurrando a grade
    // para baixo com dezenas de "fonte: 0" — a lista completa segue no title
    const hits = entries
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' · ');
    this.statusBar.innerHTML = '';
    this.statusBar.append(
      // por fonte fica no title e some no celular: quebrava em duas linhas
      el('span', { title: counts }, plural(res.items.length, 'resultado'), el('span', { class: 'ml-status-detail' }, hits ? ` — ${hits}` : '')),
    );
    const skipped = res.skipped ?? [];
    if (res.errors.length || skipped.length) {
      // erros recolhidos: uma linha por fonte morta tomava metade da tela
      const label = [
        res.errors.length ? `${plural(res.errors.length, 'fonte')} com erro` : '',
        skipped.length ? `${skipped.length} em pausa` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      this.statusBar.append(
        el(
          'details',
          { class: 'ml-status-errors' },
          el('summary', { class: 'ml-status-error' }, label),
          ...res.errors.map((e) => el('div', { class: 'ml-status-error' }, `${e.provider}: ${e.message}`)),
          ...(skipped.length
            ? [el('div', {}, `em pausa por falha recente (10 min): ${skipped.join(', ')}`)]
            : []),
        ),
      );
    }

    this.grid.innerHTML = '';
    // "continuar lendo"/marcadores/favoritos so' na home de verdade: com qualquer
    // filtro ativo eles empurravam o resultado para baixo da dobra
    const home = this.filters.page === 1 && this.isDefaultFilters();
    if (home) {
      const hero = this.hero(res);
      if (hero) this.grid.append(hero);
      this.renderShelves();
    }

    if (!res.items.length) {
      const selected = this.activeProviders().length;
      if (res.errors.length && res.errors.length >= selected) {
        this.grid.append(
          this.emptyState('todas as fontes falharam — pode ser rede ou o site fora do ar.', {
            label: 'tentar de novo',
            onclick: () => void this.run(),
          }),
        );
      } else if (this.filters.page > 1) {
        this.grid.append(
          this.emptyState('esta página está vazia.', {
            label: 'voltar ao início',
            onclick: () => {
              this.filters.page = 1;
              void this.run();
            },
          }),
        );
      } else {
        const q = this.filters.q.trim();
        this.grid.append(
          this.emptyState(
            q ? `nada encontrado para "${q}" — tente outra fonte ou limpe os filtros.` : 'nada encontrado com estes filtros.',
            this.isDefaultFilters() ? undefined : { label: 'limpar filtros', onclick: () => this.clearFilters() },
          ),
        );
      }
    }

    const cards = el('div', { class: 'ml-cards' });
    res.items.forEach((item, i) => {
      cards.append(this.card(item, i === 0 ? 'high' : i < 6 ? 'auto' : 'lazy'));
    });
    this.grid.append(cards);

    const showPager = res.items.length > 0 && (this.filters.page > 1 || res.hasMore === true);
    if (showPager) {
      this.grid.append(
        el(
          'div',
          { class: 'ml-pager' },
          el(
            'button',
            {
              class: 'ml-btn',
              type: 'button',
              disabled: this.filters.page <= 1,
              onclick: () => {
                this.filters.page--;
                void this.run();
                window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
              },
            },
            '‹ anterior',
          ),
          el('span', {}, `página ${this.filters.page}`),
          el(
            'button',
            {
              class: 'ml-btn',
              type: 'button',
              disabled: res.hasMore === undefined ? res.items.length === 0 : !res.hasMore,
              onclick: () => {
                this.filters.page++;
                void this.run();
                window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
              },
            },
            'próxima ›',
          ),
        ),
      );
    }
  }

  /**
   * Capa vinda do armazenamento local. Ela foi salva JA assinada, e assinatura de
   * um servidor antigo responde 403 para sempre: sem reparo o favorito ficaria
   * sem imagem ate' o usuario desfavoritar e favoritar de novo. No erro, busca a
   * serie de novo, troca a imagem e regrava — uma vez so' por obra.
   */
  private storedCover(provider: string, id: string, cover: string | undefined, title = ''): HTMLElement {
    if (!cover) return typeCover(title);
    const img = el('img', { src: cover, loading: 'lazy', decoding: 'async', width: '46', height: '66', alt: '', dataset: { title } });
    img.addEventListener('error', () => void this.healCover(provider, id, img), { once: true });
    return img;
  }

  private async healCover(provider: string, id: string, img: HTMLImageElement): Promise<void> {
    const fresh = await getSeries(provider, id)
      .then((d) => d.cover)
      .catch(() => undefined);
    // mesma URL de volta significa que a capa em si morreu, nao a assinatura:
    // reatribuir dispararia o erro outra vez, em laco
    if (!fresh || fresh === img.getAttribute('src')) {
      img.replaceWith(typeCover(img.dataset['title'] || img.alt));
      return;
    }
    // a capa nova tambem pode falhar: sem este fallback o card ficava em branco
    img.addEventListener('error', () => img.replaceWith(typeCover(img.dataset['title'] || img.alt)), { once: true });
    img.src = fresh;
    updateStoredSeries(provider, id, { cover: fresh });
  }

  private card(item: SeriesCard, priority: 'high' | 'auto' | 'lazy' = 'lazy'): HTMLElement {
    // a busca agregada junta a mesma obra de varios sites; sem `sources` (favoritos,
    // continuar lendo) o proprio card e' a unica origem
    const sources = item.sources?.length
      ? item.sources
      : [{ provider: item.provider, id: item.id, title: item.title }];
    let active = 0;
    const current = (): { provider: string; id: string; title: string } => sources[active]!;
    const favLabel = (on: boolean): string => `${on ? 'Desfavoritar' : 'Favoritar'} ${item.title}`;

    const favOn = isFavorite(current().provider, current().id);
    const fav = el(
      'button',
      {
        class: `ml-fav ${favOn ? 'is-on' : ''}`,
        type: 'button',
        title: favOn ? 'desfavoritar' : 'favoritar',
        'aria-label': favLabel(favOn),
        'aria-pressed': String(favOn),
        onclick: (e: Event) => {
          e.stopPropagation();
          const src = current();
          const on = toggleFavorite({ ...item, provider: src.provider, id: src.id });
          sync();
          toast(on ? `★ ${item.title} nos favoritos` : `☆ ${item.title} removido dos favoritos`);
          // na listagem de favoritos o card desfavoritado tem que sumir na hora
          if (this.showFavorites) this.renderFavorites();
        },
      },
      '★',
    );

    const alt = (item.altTitles ?? []).filter((t) => t && t !== item.title).slice(0, 3);
    const badge = el('span', { class: 'ml-badge' }, current().provider);
    const readFlag = el('span', { class: 'ml-read-flag' });

    const tabs = sources.map((src, i) =>
      el(
        'button',
        {
          class: `ml-tab ${i === active ? 'is-on' : ''}`,
          type: 'button',
          'aria-pressed': String(i === active),
          // o titulo exato daquele site: e' o que explica por que os dois casaram
          title: src.title,
          onclick: (e: Event) => {
            e.stopPropagation(); // trocar de fonte nao pode abrir a serie
            active = i;
            sync();
          },
        },
        src.provider,
      ),
    );
    const titleLink = el(
      'a',
      { class: 'ml-card-link', href: seriesHash(current().provider, current().id) },
      item.title,
    ) as HTMLAnchorElement;

    const sync = (): void => {
      const src = current();
      badge.textContent = src.provider;
      const on = isFavorite(src.provider, src.id);
      fav.classList.toggle('is-on', on);
      fav.title = on ? 'desfavoritar' : 'favoritar';
      fav.setAttribute('aria-label', favLabel(on));
      fav.setAttribute('aria-pressed', String(on));
      titleLink.href = seriesHash(src.provider, src.id);
      const read = readCount(src.provider, src.id);
      readFlag.textContent = read ? plural(read, 'lido') : '';
      readFlag.hidden = !read;
      tabs.forEach((t, i) => {
        t.classList.toggle('is-on', i === active);
        t.setAttribute('aria-pressed', String(i === active));
      });
    };
    sync();

    const open = (): void => this.handlers.onOpenSeries(current().provider, current().id);

    const cover = el('div', { class: `ml-cover ${item.cover ? 'is-loading' : ''}` });
    if (item.cover) {
      const img = el('img', {
        src: item.cover,
        loading: priority === 'lazy' ? 'lazy' : 'eager',
        fetchpriority: priority,
        decoding: 'async',
        width: '600',
        height: '900',
        alt: '',
        // onda no lugar da capa ate' a imagem chegar; some com um fade suave
        onload: (e: Event) => {
          (e.currentTarget as HTMLElement).classList.add('is-loaded');
          cover.classList.remove('is-loading');
        },
        onerror: () => cover.classList.remove('is-loading'),
      });
      // a aba de favoritos monta o card com a capa guardada, que pode ter sido
      // assinada por um servidor antigo — repara uma vez e regrava
      img.addEventListener('error', () => void this.healCover(current().provider, current().id, img), {
        once: true,
      });
      cover.append(img);
    } else {
      cover.append(typeCover(item.title, item.authors?.slice(0, 2).join(', ')));
    }
    cover.append(
      fav,
      badge,
      ...(item.rating
        ? [el('span', { class: 'ml-rating' }, `★ ${item.rating.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}`)]
        : []),
      readFlag,
      // titulo tambem sobre a capa: nao some quando a grade fica apertada
      el('div', { class: 'ml-cover-title' }, item.title),
    );

    return el(
      'article',
      {
        class: 'ml-card',
        title: [item.title, ...alt].join('\n'),
        onclick: (e: Event) => {
          if ((e.target as Element | null)?.closest?.('a, button')) return;
          open();
        },
      },
      cover,
      el('h3', {}, titleLink),
      alt.length ? el('p', { class: 'ml-alt' }, alt[0]!) : null,
      el(
        'div',
        { class: 'ml-meta' },
        item.year ? el('span', {}, String(item.year)) : null,
        item.status ? el('span', {}, STATUS_LABEL[item.status] ?? item.status) : null,
        item.type ? el('span', {}, TYPE_LABEL[item.type] ?? item.type) : null,
      ),
      // uma unica origem nao vira aba: seria ruido em quase todo card
      sources.length > 1 ? el('div', { class: 'ml-tabs' }, ...tabs) : null,
      el('div', { class: 'ml-tags' }, ...(item.tags ?? []).slice(0, 4).map((t) => el('span', {}, t))),
    );
  }

  /** Abre ou fecha a gaveta de IA (badge de IA offline, paleta, configuracoes). */
  openAiDrawer(open = true): Promise<void> {
    return this.ai.open(open);
  }

  get response(): SearchResponse | undefined {
    return this.lastResponse;
  }
}
