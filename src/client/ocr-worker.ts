import { createWorker, type Worker } from 'tesseract.js';
import { api } from './base.ts';

type Create = typeof createWorker;
type Logger = (m: { status: string; progress: number }) => void;

/** Sem o modelo do idioma nenhuma pagina do capitulo sai: quem recebe para a fila inteira. */
export class OcrModelError extends Error {
  constructor(label: string, cause: unknown) {
    super(`o modelo de OCR (${label}) não carregou. Ele é baixado no primeiro uso: confira a internet e tente de novo`, { cause });
    this.name = 'OcrModelError';
  }
}

/**
 * Sobe um worker do Tesseract. O `createWorker` engole a falha ao baixar ou abrir
 * o modelo do idioma: a promise nunca termina, e a pagina ficava em "baixando
 * modelo de idioma 0%" para sempre. O `errorHandler` e' o unico aviso que sai.
 */
export function startOcrWorker(lang: string, label: string, logger: Logger, create: Create = createWorker): Promise<Worker> {
  return new Promise((resolve, reject) => {
    create(lang, 1, {
      workerPath: '/vendor/tesseract/worker.min.js',
      corePath: '/vendor/tesseract/',
      langPath: api('/api/tessdata'),
      logger,
      // depois de pronto, o erro de cada pagina ja' rejeita a propria tarefa; aqui vira no-op
      errorHandler: (cause: unknown) => reject(new OcrModelError(label, cause)),
    }).then(resolve, reject);
  });
}
