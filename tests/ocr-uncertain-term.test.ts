import { describe, expect, test } from 'bun:test';
import { isUncertainTerm, LOW_OCR_CONFIDENCE } from '../src/server/ai.ts';
import { sanitizeBlocks } from '../src/server/page-text.ts';

describe('termo aprendido de OCR incerto', () => {
  const low = { id: 1, text: 'OCEMON FOX!', confidence: LOW_OCR_CONFIDENCE - 1 };
  const high = { id: 2, text: 'Ocelot Fox, onde esta?', confidence: 90 };

  test('so desconfia quando todo balao que traz o termo foi lido com pouca confianca', () => {
    expect(isUncertainTerm('ocemon fox', [low, high])).toBe(true);
    expect(isUncertainTerm('Ocelot Fox', [low, high])).toBe(false);
    expect(isUncertainTerm('Ocelot Fox', [{ ...low, text: 'Ocelot Fox' }, high])).toBe(false);
  });

  test('sem confianca informada (livro, versao antiga do cliente) nao desconfia', () => {
    expect(isUncertainTerm('Naruto', [{ id: 1, text: 'Naruto' }])).toBe(false);
  });

  test('a confianca vem da rede: arredonda, limita a 0-100 e ignora lixo', () => {
    const out = sanitizeBlocks([
      { id: 1, text: 'a', confidence: 57.6 },
      { id: 2, text: 'b', confidence: 900 },
      { id: 3, text: 'c', confidence: 'alta' },
    ]);
    expect(out?.map((b) => b.confidence)).toEqual([58, 100, undefined]);
  });
});
