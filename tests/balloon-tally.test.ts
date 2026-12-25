import { afterEach, describe, expect, test } from 'bun:test';
import { translateBlocks, type OcrBlock } from '../src/client/ocr.ts';
import { isSettled, tallyBalloons } from '../src/client/reader-util.ts';

const block = (id: number, text: string): OcrBlock => ({ id, text, confidence: 90, x: 0, y: 0, w: 10, h: 10 }) as OcrBlock;

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const answer = (translations: unknown): void => {
  globalThis.fetch = (async () => Response.json({ translations, engine: 'llm' })) as unknown as typeof fetch;
};

describe('contagem de baloes traduzidos', () => {
  test('vazio do tradutor (ruido, som) nao e\' falha; sem resposta e\'', async () => {
    answer([
      { id: 0, pt: 'SÓ MAIS UM PASSO.' },
      { id: 1, pt: '' },
    ]);
    const out = await translateBlocks([block(0, 'ONE MORE STEP.'), block(1, '. . I 4'), block(2, 'LOOK UP.')], {} as never);
    expect(out.map((b) => b.pt)).toEqual(['SÓ MAIS UM PASSO.', '', undefined]);
    expect(tallyBalloons(out)).toEqual({ translated: 1, failed: 1 });
    // R refaz so' o que ficou sem resposta
    expect(out.filter((b) => !isSettled(b)).map((b) => b.id)).toEqual([2]);
  });

  test('balao corrigido para vazio a mao esta\' resolvido', () => {
    expect(tallyBalloons([{ pt: undefined, edited: true }, { pt: 'OI' }])).toEqual({ translated: 1, failed: 0 });
  });
});
