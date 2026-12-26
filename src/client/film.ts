/**
 * Filme de miniaturas do rodape do leitor. Cada miniatura e' a pagina inteira (o
 * scan nao tem versao pequena), entao pedir todas de uma vez baixava dezenas de
 * paginas ao abrir o capitulo e atrasava justamente a que se quer ler. Aqui so'
 * carrega o que aparece no filme, duas por vez e depois da pagina em cena.
 */
import type { PageRef } from './api.ts';
import { el } from './ui.ts';

const PARALLEL = 2;
/** folga lateral: as vizinhas do que esta' a vista ja' chegam prontas ao rolar */
const MARGIN = '0px 160px';

export class Film {
  readonly el = el('div', { class: 'ml-film' });
  private queue = new Set<HTMLImageElement>();
  private urls = new WeakMap<Element, string>();
  private loading = 0;
  private generation = 0;
  private observer?: IntersectionObserver;

  /** `stageReady` resolve quando a pagina em cena terminou de carregar (ou falhou) */
  constructor(
    private pick: (page: number) => void,
    private stageReady: () => Promise<unknown>,
  ) {}

  clear(): void {
    this.generation++;
    this.loading = 0;
    this.queue.clear();
    this.observer?.disconnect();
    this.el.innerHTML = '';
  }

  build(pages: PageRef[]): void {
    this.clear();
    this.observer = new IntersectionObserver((entries) => this.onVisible(entries), { root: this.el, rootMargin: MARGIN });
    pages.forEach((p, i) => {
      // mesmo CORS do sheet: resposta cacheada sem cabecalhos deixava o canvas do OCR tainted
      // alt vazio: sem src, um alt com texto aparece com o icone de imagem quebrada; o nome fica no botao
      const img = el('img', { decoding: 'async', crossorigin: 'anonymous', fetchpriority: 'low', width: '46', height: '66', alt: '' });
      this.urls.set(img, p.url);
      const thumb = el('button', { class: 'ml-thumb', dataset: { page: String(i) }, 'aria-label': `página ${i + 1}`, onclick: () => this.pick(i) }, img, el('span', {}, String(i + 1)));
      this.el.append(thumb);
      this.observer!.observe(img);
    });
  }

  setCurrent(page: number): void {
    for (const t of this.el.children) t.classList.toggle('is-current', t.getAttribute('data-page') === String(page));
    this.el.querySelector('.is-current')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }

  private onVisible(entries: IntersectionObserverEntry[]): void {
    for (const { target, isIntersecting } of entries) {
      // passou correndo pelo filme e saiu: nao baixa mais
      if (isIntersecting) this.queue.add(target as HTMLImageElement);
      else this.queue.delete(target as HTMLImageElement);
    }
    while (this.loading < PARALLEL && this.queue.size) void this.loadNext();
  }

  private async loadNext(): Promise<void> {
    const generation = this.generation;
    this.loading++;
    await this.stageReady();
    // trocou de capitulo na espera: `clear` ja' zerou a contagem
    if (generation !== this.generation) return;
    const img = this.queue.values().next().value;
    if (img) {
      this.queue.delete(img);
      this.observer?.unobserve(img);
      await new Promise<void>((done) => {
        img.onload = img.onerror = () => done();
        img.src = this.urls.get(img)!;
      });
      if (generation !== this.generation) return;
    }
    this.loading--;
    if (this.queue.size) void this.loadNext();
  }
}
