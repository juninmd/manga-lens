import { mangaFailure, mangaStatus, resetMangaFailure } from './manga-ocr.ts';
import { store } from './state.ts';
import { toast } from './ui.ts';

type RowFn = (label: string, hint: string | undefined, control: HTMLElement | HTMLElement[]) => HTMLElement;
type SelectFn = <T extends string>(label: string, value: T, options: readonly (readonly [T, string])[], onChange: (next: T) => void) => HTMLElement;

/**
 * Escolha do motor de OCR. "Mangá" usa um modelo treinado em mangá japonês, baixado na
 * primeira leitura e conferido por hash; sem ele (build sem o modelo fixado, offline,
 * falha) o app segue com o Tesseract sozinho.
 */
export function mangaOcrRow(row: RowFn, select: SelectFn, changed: () => void): HTMLElement {
  let note: HTMLElement | null = null;
  const refresh = (): void => {
    void mangaStatus().then((s) => {
      if (!note) return;
      const fail = mangaFailure();
      note.textContent = !s.available
        ? 'Indisponível nesta versão: o modelo ainda não foi fixado na build.'
        : fail
          ? `Falhou nesta sessão, usando o Tesseract: ${fail}`
          : s.ready
            ? 'Modelo no disco.'
            : 'O modelo (~100 MB) baixa na primeira leitura de uma página em japonês.';
    });
  };
  const control = select(
    'Motor de OCR',
    store.settings.ocrEngine,
    [
      ['tesseract', 'Tesseract (padrão)'],
      ['manga', 'Mangá (japonês, experimental)'],
    ],
    (next) => {
      store.settings.ocrEngine = next;
      if (next === 'manga') resetMangaFailure();
      changed();
      refresh();
      if (next === 'manga') toast('abra a página e aperte R para ler de novo com o motor de mangá');
    },
  );
  const out = row('Motor de OCR', 'Lendo o estado do motor...', control);
  note = out.querySelector('small');
  refresh();
  return out;
}
