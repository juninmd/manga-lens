import { api } from './base.ts';
import { SIDE } from './manga-ocr-core.ts';
import type { MangaReply, MangaRequest } from './manga-ocr-worker.ts';

/** primeira leitura baixa ~100 MB e abre duas sessoes ONNX; as seguintes levam ~1 s */
const TIMEOUT_MS = 180_000;

export type MangaStatus = { available: boolean; ready: boolean };

let worker: Worker | null = null;
let seq = 0;
let failed: string | null = null;
const pending = new Map<number, { resolve: (t: string) => void; reject: (e: Error) => void }>();

function failAll(err: Error): void {
  for (const p of pending.values()) p.reject(err);
  pending.clear();
  worker?.terminate();
  worker = null;
}

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker('/manga-ocr-worker.js', { type: 'module' });
  worker.onmessage = (e: MessageEvent<MangaReply>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if ('error' in e.data) p.reject(new Error(e.data.error));
    else p.resolve(e.data.text);
  };
  worker.onerror = (e) => failAll(new Error(`worker do OCR de mangá caiu: ${e.message || 'erro desconhecido'}`));
  return worker;
}

/** A build traz o motor fixado (hash conferido) e os arquivos ja' estao no disco? */
export async function mangaStatus(): Promise<MangaStatus> {
  try {
    const res = await fetch(api('/api/ocr/manga'));
    if (!res.ok) return { available: false, ready: false };
    return (await res.json()) as MangaStatus;
  } catch {
    return { available: false, ready: false };
  }
}

const url = (name: string): string => new URL(api(`/api/models/${name}.onnx`), location.href).href;

/** Le o texto de um recorte de balao. Lanca se o motor falhar; `mangaFailure()` guarda o motivo. */
function readCrop(crop: HTMLCanvasElement): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = SIDE;
  canvas.height = SIDE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(crop, 0, 0, SIDE, SIDE);
  const rgba = ctx.getImageData(0, 0, SIDE, SIDE).data.buffer;
  const id = ++seq;
  const req: MangaRequest = { id, encoderUrl: url('manga-ocr-encoder'), decoderUrl: url('manga-ocr-decoder'), vocabUrl: url('manga-ocr-vocab'), rgba };
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => failAll(new Error('OCR de mangá não respondeu a tempo')), TIMEOUT_MS);
    pending.set(id, {
      resolve: (t) => {
        clearTimeout(timer);
        resolve(t);
      },
      reject: (e) => {
        clearTimeout(timer);
        reject(e);
      },
    });
    getWorker().postMessage(req, [rgba]);
  });
}

/**
 * Leitor opcional por balao: `null` se o motor nao existe nesta build, nao foi baixado ou ja' falhou
 * nesta sessao. O OCR segue com o Tesseract nesses casos, nunca trava a pagina.
 */
export async function mangaReader(): Promise<((crop: HTMLCanvasElement) => Promise<string | null>) | null> {
  if (failed) return null;
  const status = await mangaStatus();
  if (!status.available) return null;
  return async (crop) => {
    if (failed) return null;
    try {
      return await readCrop(crop);
    } catch (err) {
      failed = (err as Error).message;
      console.warn(`[ocr] OCR de mangá indisponível, voltando ao Tesseract: ${failed}`);
      return null;
    }
  };
}

export const mangaFailure = (): string | null => failed;
/** Teste e "tentar de novo": esquece a falha da sessao. */
export const resetMangaFailure = (): void => {
  failed = null;
};
