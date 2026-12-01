import { paintPage, type OcrBlock } from './ocr.ts';
import type { LetterFont } from './state.ts';

/** Qualidade do JPEG da pagina composta: o letreiro fica nitido sem dobrar o tamanho. */
const QUALITY = 0.9;

/**
 * Pagina final = scan + camada dos baloes traduzidos, a mesma que o leitor pinta
 * por cima da imagem. Sem traducao na pagina, sai o scan como esta'.
 */
export async function composeTranslatedPage(img: HTMLImageElement, blocks: OcrBlock[], font: LetterFont): Promise<Blob> {
  const width = img.naturalWidth || 1;
  const height = img.naturalHeight || 1;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas indisponivel');
  ctx.drawImage(img, 0, 0, width, height);
  if (blocks.some((b) => b.pt?.trim())) {
    const overlay = document.createElement('canvas');
    paintPage(overlay, blocks, { showOriginal: false, font, width, height });
    ctx.drawImage(overlay, 0, 0);
  }
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('nao consegui gerar a imagem'))), 'image/jpeg', QUALITY);
    } catch (err) {
      // canvas "tainted" (imagem sem CORS): sem como exportar
      reject(err);
    }
  });
}
