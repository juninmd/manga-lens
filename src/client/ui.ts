type Props = Record<string, unknown>;
type Child = Node | string | null | undefined | false;

/** Helper minimo de DOM — evita framework para manter o bundle leve. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = String(v);
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function')
      node.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

/** append que aceita null/false — deixa o JSX-like condicional legivel. */
export function appendAll(node: ParentNode, ...children: Child[]): void {
  for (const child of children) if (child) node.append(child);
}

export const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Mantem o foco dentro de um dialogo/drawer modal enquanto o Tab anda. */
export function trapTab(event: KeyboardEvent, container: HTMLElement): void {
  if (event.key !== 'Tab') return;
  const nodes = [
    ...container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ].filter((node) => node.getClientRects().length > 0 && !node.closest('[hidden], [inert]'));
  if (!nodes.length) return;
  const first = nodes[0]!;
  const last = nodes[nodes.length - 1]!;
  const active = document.activeElement;
  if (event.shiftKey) {
    if (active === first || !container.contains(active)) {
      event.preventDefault();
      last.focus();
    }
  } else if (active === last || !container.contains(active)) {
    event.preventDefault();
    first.focus();
  }
}

export const qs = <T extends Element>(sel: string, root: ParentNode = document): T => {
  const found = root.querySelector<T>(sel);
  if (!found) throw new Error(`elemento não encontrado: ${sel}`);
  return found;
};

/**
 * Erro ficava 4,2s como o aviso comum — "OCR falhou: ..." sumia antes de ser
 * lido. Erro dura mais, e' `role=alert`, e qualquer toast pausa o relogio
 * enquanto o mouse/foco esta' sobre ele e pode ser fechado no ✕.
 */
export function toast(message: string, kind: 'info' | 'error' = 'info'): void {
  const host = document.getElementById('toasts') ?? document.body;
  const ttl = kind === 'error' ? 8000 : 4200;
  let hideTimer: number | undefined;
  let removeTimer: number | undefined;
  // depois do ✕ o mouse sai do toast e `arm` ressuscitava um no' invisivel por ate' 8s
  let closed = false;
  const dismiss = (): void => {
    closed = true;
    clearTimeout(hideTimer);
    clearTimeout(removeTimer);
    node.classList.add('is-out');
    removeTimer = window.setTimeout(() => node.remove(), 600);
  };
  const arm = (): void => {
    if (closed) return;
    clearTimeout(hideTimer);
    clearTimeout(removeTimer);
    hideTimer = window.setTimeout(dismiss, ttl);
  };
  const pause = (): void => {
    if (closed) return;
    clearTimeout(hideTimer);
    clearTimeout(removeTimer);
    node.classList.remove('is-out');
  };
  const node = el(
    'div',
    {
      class: `ml-toast ${kind === 'error' ? 'is-error' : ''}`,
      role: kind === 'error' ? 'alert' : 'status',
      onmouseenter: pause,
      onmouseleave: arm,
      onfocusin: pause,
      onfocusout: arm,
    },
    el('span', { class: 'ml-toast-text' }, message),
    el('button', { class: 'ml-toast-close', type: 'button', 'aria-label': 'fechar', onclick: dismiss }, '✕'),
  );
  host.append(node);
  arm();
}

export const debounce = <A extends unknown[]>(fn: (...a: A) => void, ms: number): ((...a: A) => void) => {
  let t: number | undefined;
  return (...a: A) => {
    clearTimeout(t);
    t = window.setTimeout(() => fn(...a), ms);
  };
};

/** Entrega um arquivo gerado no app como download do navegador. */
export function saveBlob(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export const STATUS_LABEL: Record<string, string> = {
  ongoing: 'em publicação',
  completed: 'completo',
  hiatus: 'hiato',
  cancelled: 'cancelado',
  upcoming: 'em breve',
};

export const LANG_LABEL: Record<string, string> = {
  'pt-br': 'Português (BR)',
  en: 'Inglês',
  ja: 'Japonês',
  ko: 'Coreano',
  zh: 'Chinês',
  es: 'Espanhol',
  'es-la': 'Espanhol (LA)',
  fr: 'Francês',
  it: 'Italiano',
  de: 'Alemão',
  ru: 'Russo',
  id: 'Indonésio',
  local: 'arquivo local',
  // codigos que o MangaDex devolve crus (translatedLanguage)
  pt: 'Português (PT)',
  'zh-hk': 'Chinês (HK)',
  vi: 'Vietnamita',
  tr: 'Turco',
  pl: 'Polonês',
  uk: 'Ucraniano',
  ar: 'Árabe',
  th: 'Tailandês',
  hu: 'Húngaro',
  nl: 'Holandês',
  ro: 'Romeno',
  cs: 'Tcheco',
  bg: 'Búlgaro',
  fa: 'Persa',
  he: 'Hebraico',
  ms: 'Malaio',
  tl: 'Filipino',
  'ja-ro': 'Japonês (romaji)',
  'zh-ro': 'Chinês (romanizado)',
  'ko-ro': 'Coreano (romanizado)',
};

export const langLabel = (code: string): string => LANG_LABEL[code] ?? code;

/** tipo da obra como vem do provider ('comic') -> rotulo do filtro ('HQ / OEL') */
export const TYPE_LABEL: Record<string, string> = {
  manga: 'Mangá',
  manhwa: 'Manhwa',
  manhua: 'Manhua',
  comic: 'HQ / OEL',
  oel: 'HQ / OEL',
  book: 'Livro',
  local: 'Biblioteca local',
};

/** PDF escaneado vem como `comic` (le da esquerda para a direita), mas para quem le e' um livro. */
export const typeLabel = (d: { type?: string; contentType?: string }): string =>
  d.contentType === 'livro' ? TYPE_LABEL['book']! : (TYPE_LABEL[d.type ?? ''] ?? d.type ?? '');

/** `plural(1, 'página')` -> '1 pagina'; `plural(2, 'balão', 'balões')` -> '2 baloes' */
export const plural = (n: number, sing: string, plur = `${sing}s`): string =>
  `${n.toLocaleString('pt-BR')} ${n === 1 ? sing : plur}`;

/**
 * Capa tipografica para obra sem imagem (livro em TXT, titulo do acervo sem
 * capa): titulo e autor sobre uma cor derivada do proprio titulo — a mesma obra
 * tem sempre a mesma capa, e a estante deixa de ser uma fila de "?".
 */
export function typeCover(title: string, byline?: string): HTMLElement {
  let hash = 0;
  for (const ch of title) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  const node = el(
    'div',
    { class: 'ml-nocover ml-typecover', 'aria-hidden': 'true' },
    el('span', { class: 'ml-typecover-title' }, title),
    byline ? el('span', { class: 'ml-typecover-by' }, byline) : null,
  );
  node.style.setProperty('--cover-hue', String(hash % 360));
  return node;
}
