/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm';
import { greedyDecode, idsToText, parseVocab, SIDE, toPixelValues } from './manga-ocr-core.ts';

export interface MangaRequest {
  id: number;
  encoderUrl: string;
  decoderUrl: string;
  vocabUrl: string;
  /** RGBA SIDExSIDE, ja' esticado pela thread principal */
  rgba: ArrayBuffer;
}

export type MangaReply = { id: number; text: string } | { id: number; error: string };

interface Loaded {
  encoder: ort.InferenceSession;
  decoder: ort.InferenceSession;
  vocab: string[];
}

let loaded: Promise<Loaded> | null = null;

async function bytes(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`modelo de mangá indisponível (${res.status}): ${await res.text().catch(() => '')}`);
  return new Uint8Array(await res.arrayBuffer());
}

function expect(session: ort.InferenceSession, kind: 'inputNames' | 'outputNames', names: string[], label: string): void {
  const have = session[kind];
  const missing = names.filter((n) => !have.includes(n));
  // formato de exportacao diferente do esperado: falhar aqui e' melhor que ler lixo
  if (missing.length) throw new Error(`${label}: faltam ${missing.join(', ')} (o modelo tem ${have.join(', ')})`);
}

function load(req: MangaRequest): Promise<Loaded> {
  ort.env.wasm.wasmPaths = { wasm: '/vendor/ort/ort-wasm-simd-threaded.wasm' };
  ort.env.wasm.numThreads = 1;
  loaded ??= (async () => {
    const opts = { executionProviders: ['wasm'] };
    const [enc, dec, vocab] = await Promise.all([bytes(req.encoderUrl), bytes(req.decoderUrl), bytes(req.vocabUrl)]);
    const encoder = await ort.InferenceSession.create(enc, opts);
    const decoder = await ort.InferenceSession.create(dec, opts);
    expect(encoder, 'inputNames', ['pixel_values'], 'codificador');
    expect(decoder, 'inputNames', ['input_ids', 'encoder_hidden_states'], 'decodificador');
    return { encoder, decoder, vocab: parseVocab(new TextDecoder().decode(vocab)) };
  })().catch((err: unknown) => {
    loaded = null;
    throw err;
  });
  return loaded;
}

async function read(req: MangaRequest): Promise<string> {
  const { encoder, decoder, vocab } = await load(req);
  const pixels = toPixelValues(new Uint8ClampedArray(req.rgba));
  const enc = await encoder.run({ pixel_values: new ort.Tensor('float32', pixels, [1, 3, SIDE, SIDE]) });
  const hidden = enc[encoder.outputNames[0]!]!;
  // sem cache de chaves/valores: O(n^2), mas n e' de dezenas de tokens e o modelo e' pequeno
  const ids = await greedyDecode(async (prefix) => {
    const out = await decoder.run({
      input_ids: new ort.Tensor('int64', BigInt64Array.from(prefix, BigInt), [1, prefix.length]),
      encoder_hidden_states: hidden,
    });
    const logits = out[decoder.outputNames[0]!]!;
    const vocabSize = logits.dims[logits.dims.length - 1]!;
    return (logits.data as Float32Array).subarray((prefix.length - 1) * vocabSize, prefix.length * vocabSize);
  });
  return idsToText(ids, vocab);
}

self.onmessage = (e: MessageEvent<MangaRequest>) => {
  const { id } = e.data;
  read(e.data).then(
    (text) => self.postMessage({ id, text } satisfies MangaReply),
    (err: unknown) => self.postMessage({ id, error: err instanceof Error ? err.message : String(err) } satisfies MangaReply),
  );
};
