import { describe, expect, test } from 'bun:test';
import { chapterLabel, chapterRange, runQueue, type QueueJob } from '../src/client/download-queue.ts';

const job = (n: number): QueueJob => ({ provider: 'p', chapter: `c${n}`, series: 'S', label: `Cap. ${n}` });

describe('fila de download de capitulos', () => {
  test('roda em ordem, um por vez, e conta os que deram certo', async () => {
    const order: string[] = [];
    let inFlight = 0;
    const res = await runQueue([job(1), job(2), job(3)], async (j) => {
      inFlight++;
      expect(inFlight).toBe(1);
      order.push(j.chapter);
      await Bun.sleep(1);
      inFlight--;
      return { saved: `/lib/${j.chapter}.cbz`, pages: 10 };
    });
    expect(order).toEqual(['c1', 'c2', 'c3']);
    expect(res).toEqual({ done: 3, failed: [], cancelled: false });
  });

  test('capitulo que falha entra no resumo e a fila continua', async () => {
    const res = await runQueue([job(1), job(2), job(3)], async (j) => {
      if (j.chapter === 'c2') throw new Error('upstream 502');
      return { saved: 'x', pages: 1 };
    });
    expect(res.done).toBe(2);
    expect(res.failed).toEqual([{ label: 'Cap. 2', error: expect.any(String) }]);
  });

  test('cancelar para antes do proximo capitulo', async () => {
    const ctrl = new AbortController();
    const seen: string[] = [];
    const res = await runQueue(
      [job(1), job(2), job(3)],
      async (j) => {
        seen.push(j.chapter);
        if (j.chapter === 'c1') ctrl.abort();
        return { saved: 'x', pages: 1 };
      },
      { signal: ctrl.signal },
    );
    expect(seen).toEqual(['c1']);
    expect(res).toMatchObject({ done: 1, cancelled: true });
  });

  test('sem biblioteca local o arquivo vai para onFile', async () => {
    const files: string[] = [];
    await runQueue([job(1)], async () => ({ file: new Blob(['x']), name: 'S - Cap. 1.cbz' }), {
      onFile: (_f, name) => files.push(name),
    });
    expect(files).toEqual(['S - Cap. 1.cbz']);
  });

  test('intervalo aceita as pontas em qualquer ordem', () => {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    expect(chapterRange(list, 'b', 'd').map((c) => c.id)).toEqual(['b', 'c', 'd']);
    expect(chapterRange(list, 'd', 'b').map((c) => c.id)).toEqual(['b', 'c', 'd']);
    expect(chapterRange(list, 'x', 'b')).toEqual([]);
  });

  test('rotulo do capitulo', () => {
    expect(chapterLabel({ id: '1', number: '12' })).toBe('Cap. 12');
    expect(chapterLabel({ id: '1', title: 'Prologo' })).toBe('Prologo');
    expect(chapterLabel({ id: 'abc' })).toBe('abc');
  });
});
