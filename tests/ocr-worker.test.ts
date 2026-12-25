import { describe, expect, test } from 'bun:test';
import type { createWorker } from 'tesseract.js';
import { OcrModelError, startOcrWorker } from '../src/client/ocr-worker.ts';

type Create = typeof createWorker;
const silent = () => undefined;

describe('startOcrWorker', () => {
  test('modelo que nao baixa rejeita, em vez de esperar para sempre', async () => {
    // o tesseract.js avisa so' pelo errorHandler; a promise dele nunca termina
    const create = ((_lang: string, _oem: number, options: { errorHandler: (e: unknown) => void }) => {
      queueMicrotask(() => options.errorHandler('Network error. Response code: 502'));
      return new Promise(() => undefined);
    }) as unknown as Create;
    await expect(startOcrWorker('jpn', 'japonês', silent, create)).rejects.toBeInstanceOf(OcrModelError);
  });

  test('erro de uma pagina depois de pronto nao derruba o worker', async () => {
    let fail: (e: unknown) => void = silent;
    const worker = { id: 'w' };
    const create = (async (_lang: string, _oem: number, options: { errorHandler: (e: unknown) => void }) => {
      fail = options.errorHandler;
      return worker;
    }) as unknown as Create;
    expect(await startOcrWorker('eng', 'inglês', silent, create)).toBe(worker as never);
    expect(() => fail('pagina ruim')).not.toThrow();
  });
});
