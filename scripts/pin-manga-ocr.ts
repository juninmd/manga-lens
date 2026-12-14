/**
 * Fixa o OCR de mangá: resolve a revisao atual do repositorio no Hugging Face, baixa os tres
 * arquivos, calcula SHA-256 e tamanho e grava tudo em src/server/manga-ocr-manifest.json.
 * Rode uma vez, de uma rede que alcance huggingface.co, e commite o manifesto.
 *
 *   bun run pin:manga-ocr [--repo dono/nome] [--revision <sha>]
 *   bun run pin:manga-ocr --encoder onnx/encoder_model.onnx --decoder onnx/decoder_model.onnx
 */
import { createHash } from 'node:crypto';

const MANIFEST = new URL('../src/server/manga-ocr-manifest.json', import.meta.url);
const manifest = (await Bun.file(MANIFEST).json()) as {
  repo: string;
  revision: string;
  files: Record<string, { path: string; sha256: string; bytes: number }>;
};

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const repo = flag('repo') ?? manifest.repo;
if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`repositorio invalido: ${repo}`);
const paths: Record<string, string | undefined> = {
  'manga-ocr-encoder': flag('encoder'),
  'manga-ocr-decoder': flag('decoder'),
  'manga-ocr-vocab': flag('vocab'),
};

let revision = flag('revision');
if (!revision) {
  const res = await fetch(`https://huggingface.co/api/models/${repo}`);
  if (!res.ok) throw new Error(`nao consegui resolver a revisao de ${repo}: HTTP ${res.status}`);
  revision = ((await res.json()) as { sha?: string }).sha;
}
if (!revision || !/^[0-9a-f]{40}$/.test(revision)) throw new Error(`revisao invalida: ${revision}`);

manifest.repo = repo;
manifest.revision = revision;
for (const [name, file] of Object.entries(manifest.files)) {
  file.path = paths[name] ?? file.path;
  const url = `https://huggingface.co/${repo}/resolve/${revision}/${file.path}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status} em ${url} (use --encoder/--decoder/--vocab para outro caminho)`);
  const buf = new Uint8Array(await res.arrayBuffer());
  file.bytes = buf.byteLength;
  file.sha256 = createHash('sha256').update(buf).digest('hex');
  console.log(`${name}: ${file.path} ${(buf.byteLength / 1e6).toFixed(1)} MB sha256=${file.sha256.slice(0, 16)}...`);
}

await Bun.write(MANIFEST, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`manifesto gravado (revisao ${revision.slice(0, 12)}). Confira o diff e commite.`);
