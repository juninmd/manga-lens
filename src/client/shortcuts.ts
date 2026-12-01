import { el } from './ui.ts';

/**
 * Lista unica dos atalhos de teclado (tecla `?`). Cada tela mostra o grupo
 * dela; fora dos leitores aparece tudo, para descobrir os atalhos antes de abrir
 * um capitulo.
 */
export interface ShortcutGroup {
  title: string;
  rows: [keys: string, what: string][];
}

export const GLOBAL_SHORTCUTS: ShortcutGroup = {
  title: 'Geral',
  rows: [
    ['Ctrl+K', 'paleta de comandos'],
    ['/', 'buscar no catalogo'],
    ['Ctrl+,', 'configuracoes'],
    ['?', 'esta lista'],
    ['Esc', 'fechar painel'],
  ],
};

export const MANGA_SHORTCUTS: ShortcutGroup = {
  title: 'Leitor de manga',
  rows: [
    ['← → ↑ ↓ / espaco', 'virar pagina (setas seguem o sentido RTL)'],
    ['R', 'traduzir o capitulo'],
    ['O', 'so OCR nas paginas visiveis, sem traduzir'],
    ['T', 'mostrar/esconder o original'],
    ['L', 'lente: segure o ponteiro para espiar a traducao'],
    ['F', 'tela cheia'],
    ['0 / 1', 'ajustar a pagina / tamanho real'],
    ['+ / −', 'zoom'],
    ['Shift+D', 'deslocar a dupla (capa sozinha)'],
    ['?', 'esta lista'],
    ['Esc', 'fechar painel / sair do leitor'],
  ],
};

export const BOOK_SHORTCUTS: ShortcutGroup = {
  title: 'Leitor de livro',
  rows: [
    ['T', 'traduzir o capitulo'],
    ['B', 'bilingue: original e traducao lado a lado'],
    ['L', 'ler em voz alta'],
    ['G', 'glossario da obra'],
    ['[ / ]', 'capitulo anterior / proximo'],
    ['?', 'esta lista'],
    ['Esc', 'sair do livro'],
  ],
};

let open: { node: HTMLElement; back?: HTMLElement } | null = null;

export const shortcutHelpOpen = (): boolean => open !== null;

/** Fecha a lista aberta e devolve o foco a quem estava com ele. Devolve se havia lista. */
export function closeShortcutHelp(): boolean {
  if (!open) return false;
  const { node, back } = open;
  open = null;
  node.remove();
  window.removeEventListener('keydown', onEscape, true);
  // fechar com o ✕ focado mandava o foco para o body (Tab recomecava do documento)
  if (back?.isConnected) back.focus();
  return true;
}

// captura na window: roda antes do Esc do leitor, do livro e das gavetas do
// catalogo — um Esc fecha so' a lista, nao a camada de baixo junto
function onEscape(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || !open) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  closeShortcutHelp();
}

/**
 * Abre (ou fecha, se ja' aberta) a lista com os grupos dados. `container` e' o
 * elemento que vai em tela cheia (o leitor), para a lista aparecer por cima dele.
 */
export function toggleShortcutHelp(groups: ShortcutGroup[], container: HTMLElement = document.body): void {
  if (closeShortcutHelp()) return;
  const back = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
  const node = el(
    'div',
    { class: 'ml-help', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Atalhos de teclado' },
    el(
      'div',
      { class: 'ml-popover-head' },
      el('span', { class: 'ml-popover-title' }, 'Atalhos de teclado'),
      el('button', { class: 'ml-btn ml-btn-ghost ml-btn-sm', 'aria-label': 'fechar', onclick: () => closeShortcutHelp() }, '✕'),
    ),
    ...groups.flatMap((g) => [
      ...(groups.length > 1 ? [el('h3', { class: 'ml-help-group' }, g.title)] : []),
      el('dl', {}, ...g.rows.flatMap(([k, v]) => [el('dt', {}, el('kbd', {}, k)), el('dd', {}, v)])),
    ]),
  );
  open = { node, back };
  container.append(node);
  window.addEventListener('keydown', onEscape, true);
  node.querySelector<HTMLElement>('button')?.focus();
}
