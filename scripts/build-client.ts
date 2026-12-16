import { mkdir, copyFile } from 'node:fs/promises';

await mkdir('public', { recursive: true });

const result = await Bun.build({
  entrypoints: ['src/client/main.ts'],
  outdir: 'public',
  naming: '[dir]/app.[ext]',
  target: 'browser',
  minify: true,
  sourcemap: 'linked',
  define: { 'process.env.NODE_ENV': '"production"' },
});

// worker do detector de texto: bundle proprio, carregado por `new Worker('/detector-worker.js')`
const worker = await Bun.build({
  entrypoints: ['src/client/detector-worker.ts'],
  outdir: 'public',
  naming: '[dir]/detector-worker.[ext]',
  target: 'browser',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});

// worker do OCR de mangá (manga-ocr em ONNX): so' roda se o manifesto estiver fixado
const mangaWorker = await Bun.build({
  entrypoints: ['src/client/manga-ocr-worker.ts'],
  outdir: 'public',
  naming: '[dir]/manga-ocr-worker.[ext]',
  target: 'browser',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});

for (const build of [result, worker, mangaWorker]) {
  if (build.success) continue;
  for (const log of build.logs) console.error(log);
  process.exit(1);
}

await copyFile('src/client/index.html', 'public/index.html');
await copyFile('src/client/styles.css', 'public/styles.css');
await copyFile('src/client/theme-v2.css', 'public/theme-v2.css');
await copyFile('src/client/jobs.css', 'public/jobs.css');

// Sonido (design system do juninmd): tokens dos temas + base, sob `@layer sonido.*`,
// entao as regras do app (fora de camada) sempre vencem. Fontes Inter e Bricolage
// Grotesque vao junto: no app desktop nao ha' CDN nem node_modules.
await mkdir('public/vendor/sonido', { recursive: true });
await copyFile('node_modules/@juninmd/sonido/dist/css/base.css', 'public/vendor/sonido/base.css');
for (const font of ['inter', 'bricolage-grotesque']) {
  const from = `node_modules/@fontsource-variable/${font}`;
  const to = `public/vendor/fonts/${font}`;
  await mkdir(`${to}/files`, { recursive: true });
  await copyFile(`${from}/index.css`, `${to}/index.css`);
  const css = await Bun.file(`${from}/index.css`).text();
  for (const [, file] of css.matchAll(/url\(\.\/files\/([\w.-]+)\)/g)) {
    await copyFile(`${from}/files/${file}`, `${to}/files/${file}`);
  }
}

// Worker/core do Tesseract entram no bundle: no app desktop nao existe node_modules.
await mkdir('public/vendor/tesseract', { recursive: true });
const vendor = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // so' as variantes LSTM: o worker roda com OEM 1, as legacy nunca sao pedidas
  ...['lstm', 'simd-lstm', 'relaxedsimd-lstm'].flatMap((variant) => {
    const name = `tesseract-core-${variant}`;
    return [
      [`node_modules/tesseract.js-core/${name}.wasm.js`, `${name}.wasm.js`],
      [`node_modules/tesseract.js-core/${name}.wasm`, `${name}.wasm`],
    ];
  }),
] as [string, string][];

let copied = 0;
for (const [from, to] of vendor) {
  if (!(await Bun.file(from).exists())) continue;
  await copyFile(from, `public/vendor/tesseract/${to}`);
  copied++;
}

// Runtime WASM do onnxruntime (detector de texto): o loader ja' vem no bundle, so' o .wasm e' buscado
await mkdir('public/vendor/ort', { recursive: true });
await copyFile('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm', 'public/vendor/ort/ort-wasm-simd-threaded.wasm');

console.log(`client compilado (${result.outputs.length} artefatos, ${copied} arquivos do tesseract, runtime ONNX)`);
