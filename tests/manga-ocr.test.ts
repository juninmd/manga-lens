import { describe, expect, test } from 'bun:test';
import { BOS, EOS, greedyDecode, idsToText, MAX_TOKENS, parseVocab, SIDE, toPixelValues } from '../src/client/manga-ocr-core.ts';
import { MANGA_CONFIDENCE, readWithManga } from '../src/client/ocr.ts';
import server from '../src/server/index.ts';
import { loadMangaOcrSpecs, mangaOcrStatus, MODELS } from '../src/server/models.ts';

const logits = (hot: number, size = 8): Float32Array => Float32Array.from({ length: size }, (_, i) => (i === hot ? 5 : 0));
const VOCAB = parseVocab(['[PAD]', '[UNK]', '[CLS]', '[SEP]', '[MASK]', 'こ', 'ん', '##に', 'ち', 'は', ' ', '…'].join('\r\n'));

describe('OCR de manga: nucleo', () => {
  test('pixel_values: cinza replicado em CHW, branco = 1 e preto = -1', () => {
    const rgba = new Uint8ClampedArray(SIDE * SIDE * 4).fill(255);
    rgba.set([0, 0, 0, 255], 0);
    const px = toPixelValues(rgba);
    const plane = SIDE * SIDE;
    expect(px).toHaveLength(3 * plane);
    expect([px[0], px[plane], px[2 * plane]]).toEqual([-1, -1, -1]);
    expect(px[1]).toBeCloseTo(1, 5);
    expect(() => toPixelValues(new Uint8Array(10))).toThrow('esperava');
  });

  test('decodificacao gulosa para no [SEP] e entrega o prefixo ao modelo a cada passo', async () => {
    const script = [5, 6, 7, EOS];
    const seen: number[][] = [];
    const ids = await greedyDecode(async (prefix) => {
      seen.push([...prefix]);
      return logits(script[prefix.length - 1]!);
    });
    expect(ids).toEqual([5, 6, 7]);
    expect(seen[0]).toEqual([BOS]);
    expect(seen[2]).toEqual([BOS, 5, 6]);
  });

  test('modelo em loop (mesmo token sem parar) ou que nunca fecha nao trava', async () => {
    const loop = await greedyDecode(async () => logits(5));
    expect(loop.length).toBeLessThan(12);
    let n = 0;
    const endless = await greedyDecode(async () => logits(5 + (n++ % 3)));
    expect(endless).toHaveLength(MAX_TOKENS);
  });

  test('ids viram texto sem especiais, sem espaco e sem marca de subpalavra', () => {
    expect(idsToText([BOS, 5, 6, 7, 8, 9, EOS], VOCAB)).toBe('こんにちは');
    expect(idsToText([5, 10, 9, 99], VOCAB)).toBe('こは');
    expect(idsToText([5, 11, 11, 11], VOCAB)).toBe('こ…');
  });
});

describe('OCR de manga: integracao', () => {
  test('leitura vazia ou com falha cai para o Tesseract (null)', async () => {
    expect(await readWithManga(async () => null, {} as HTMLCanvasElement)).toBeNull();
    expect(await readWithManga(async () => '  \n ', {} as HTMLCanvasElement)).toBeNull();
    expect(await readWithManga(async () => ' こんにちは ', {} as HTMLCanvasElement)).toBe('こんにちは');
  });

  test('a confianca fixa do manga-ocr fica acima do corte de OCR incerto do glossario', async () => {
    const { LOW_OCR_CONFIDENCE } = await import('../src/server/ai.ts');
    expect(MANGA_CONFIDENCE).toBeGreaterThan(LOW_OCR_CONFIDENCE);
  });
});

describe('OCR de manga: manifesto e modelos', () => {
  const sha = 'a'.repeat(64);
  const files = (path: string) => ({
    'manga-ocr-encoder': { path, sha256: sha, bytes: 10 },
    'manga-ocr-decoder': { path: 'onnx/d.onnx', sha256: sha, bytes: 20 },
    'manga-ocr-vocab': { path: 'vocab.txt', sha256: sha, bytes: 30 },
  });

  test('sem revisao fixada nada entra na lista de modelos servidos', () => {
    expect(loadMangaOcrSpecs({ repo: 'a/b', revision: '', files: files('onnx/e.onnx') })).toEqual({});
    expect(Object.keys(MODELS).some((n) => n.startsWith('manga-ocr'))).toBe(false);
  });

  test('fixado: URL presa na revisao, com hash e tamanho do manifesto', () => {
    const rev = 'b'.repeat(40);
    const specs = loadMangaOcrSpecs({ repo: 'a/b', revision: rev, files: files('onnx/e.onnx') });
    expect(specs['manga-ocr-encoder']).toEqual({ url: `https://huggingface.co/a/b/resolve/${rev}/onnx/e.onnx`, sha256: sha, bytes: 10 });
    expect(Object.keys(specs)).toHaveLength(3);
  });

  test('caminho com .. , hash curto ou tamanho zero sao recusados', () => {
    const rev = 'b'.repeat(40);
    expect(loadMangaOcrSpecs({ repo: 'a/b', revision: rev, files: files('../x.onnx') })['manga-ocr-encoder']).toBeUndefined();
    const bad = files('onnx/e.onnx');
    bad['manga-ocr-decoder'] = { path: 'd', sha256: 'abc', bytes: 1 };
    bad['manga-ocr-vocab'] = { path: 'v', sha256: sha, bytes: 0 };
    expect(Object.keys(loadMangaOcrSpecs({ repo: 'a/b', revision: rev, files: bad }))).toEqual(['manga-ocr-encoder']);
  });

  test('status: indisponivel na build sem fixacao, e a rota responde sem baixar nada', async () => {
    expect(await mangaOcrStatus()).toEqual({ available: false, ready: false });
    const res = await server.fetch(new Request('http://localhost/api/ocr/manga'));
    expect(await res.json()).toEqual({ available: false, ready: false });
    expect((await server.fetch(new Request('http://localhost/api/models/manga-ocr-encoder.onnx'))).status).toBe(404);
  });
});
