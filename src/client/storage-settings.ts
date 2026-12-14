import { clearStorageArea, getStorage, humanizeError, type StorageArea } from './api.ts';
import { el, toast } from './ui.ts';

/** Bytes em MB/GB com virgula: o mesmo formato da tela de atualizacao. */
export function fmtBytes(n: number): string {
  if (n < 1024 * 1024) return n <= 0 ? '0 MB' : '< 1 MB';
  const gb = n / 1024 ** 3;
  if (gb >= 1) return `${gb.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB`;
  return `${Math.round(n / 1024 / 1024).toLocaleString('pt-BR')} MB`;
}

/**
 * Quanto o app guarda em disco (cache de imagens, traducoes, livros e modelos do OCR)
 * e um botao para esvaziar cada area. Nada aqui apaga progresso, favoritos ou glossario.
 */
export function storageBlock(): HTMLElement {
  const host = el('div', { class: 'ml-set-storage', 'aria-live': 'polite' }, el('small', {}, 'medindo o disco...'));

  const draw = (areas: StorageArea[]): void => {
    const total = areas.reduce((s, a) => s + a.bytes, 0);
    host.replaceChildren(
      ...areas.map((a) =>
        el(
          'div',
          { class: 'ml-set-row' },
          el('div', { class: 'ml-set-text' }, el('b', {}, `${a.label} · ${fmtBytes(a.bytes)}`), el('small', {}, a.hint)),
          el(
            'div',
            { class: 'ml-set-control' },
            el(
              'button',
              {
                class: 'ml-btn ml-btn-ghost',
                type: 'button',
                disabled: a.bytes <= 0,
                'aria-label': `Limpar ${a.label}`,
                onclick: () => {
                  if (!confirm(`Limpar "${a.label}"? ${a.hint}`)) return;
                  void clearStorageArea(a.area)
                    .then((r) => {
                      draw(r.areas);
                      toast(`${a.label} limpo`);
                    })
                    .catch((err) => toast(`não consegui limpar: ${humanizeError(err)}`, 'error'));
                },
              },
              'Limpar',
            ),
          ),
        ),
      ),
      el('p', { class: 'ml-set-note' }, `Total em disco: ${fmtBytes(total)}. Progresso, favoritos, glossário e capítulos baixados para a sua biblioteca não entram aqui.`),
    );
  };

  void getStorage()
    .then((r) => draw(r.areas))
    .catch((err) => host.replaceChildren(el('small', {}, `não consegui medir o disco: ${humanizeError(err)}`)));
  return host;
}
