/**
 * Parte pura do OCR de mangá (manga-ocr, ViT + decodificador BERT em ONNX): pre e pos
 * processamento e a decodificacao gulosa. Sem ONNX nem DOM, para testar sem baixar modelo.
 */

/** Entrada do ViT do manga-ocr. */
export const SIDE = 224;
/** ids especiais do vocabulario do manga-ocr: [PAD] [UNK] [CLS] [SEP] [MASK] */
export const PAD = 0;
export const BOS = 2;
export const EOS = 3;
const FIRST_REAL_TOKEN = 5;
/** Um balao raramente passa de 40 caracteres; o teto evita o loop quando o modelo nao fecha. */
export const MAX_TOKENS = 64;
/** o mesmo token tantas vezes seguidas e' o modelo em loop sobre arte, nao texto */
const MAX_RUN = 8;

/** RGBA SIDExSIDE -> CHW float32: cinza replicado nos 3 canais, (x/255 - 0.5) / 0.5. */
export function toPixelValues(rgba: ArrayLike<number>): Float32Array {
  const plane = SIDE * SIDE;
  if (rgba.length !== plane * 4) throw new Error(`esperava ${SIDE}x${SIDE} RGBA, veio ${rgba.length} bytes`);
  const out = new Float32Array(3 * plane);
  for (let i = 0; i < plane; i++) {
    const luma = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!;
    const v = luma / 127.5 - 1;
    out[i] = v;
    out[plane + i] = v;
    out[2 * plane + i] = v;
  }
  return out;
}

/** Indice do maior logit; NaN nunca vence. */
export function argmax(logits: ArrayLike<number>): number {
  let best = -1;
  let max = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < logits.length; i++) {
    const v = logits[i]!;
    if (v > max) {
      max = v;
      best = i;
    }
  }
  return best;
}

/**
 * Decodificacao gulosa. `step(ids)` devolve os logits da ULTIMA posicao dado o prefixo.
 * Para no [SEP], no teto de tokens ou quando o mesmo token se repete em loop.
 */
export async function greedyDecode(step: (ids: number[]) => Promise<ArrayLike<number>>, maxTokens = MAX_TOKENS): Promise<number[]> {
  const ids = [BOS];
  let run = 0;
  while (ids.length <= maxTokens) {
    const next = argmax(await step(ids));
    if (next < 0 || next === EOS || next === PAD) break;
    run = next === ids[ids.length - 1] ? run + 1 : 1;
    if (run > MAX_RUN) break;
    ids.push(next);
  }
  return ids.slice(1);
}

/** vocab.txt: um token por linha, o numero da linha e' o id. */
export const parseVocab = (text: string): string[] => text.split('\n').map((l) => l.replace(/\r$/, ''));

/** ids -> texto: sem especiais, sem espacos (japones nao os usa), reticencias normalizadas. */
export function idsToText(ids: number[], vocab: string[]): string {
  return ids
    .filter((id) => id >= FIRST_REAL_TOKEN && id < vocab.length)
    .map((id) => vocab[id]!.replace(/^##/, ''))
    .join('')
    .replace(/\s+/g, '')
    .replace(/…/g, '...')
    .replace(/[・.。]{3,}/g, '…');
}
