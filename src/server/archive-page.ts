import { extname, join } from 'node:path';
import { pdfPageImage } from './pdf.ts';
import { assertInsideLibrary } from './providers/local.ts';
import { readRarEntry } from './rar.ts';
import { readZipEntry, readZipIndex } from './zip.ts';

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
};

/**
 * Erro ao ler um arquivo da biblioteca, com o status e a mensagem que o usuario ve.
 * Fora da biblioteca e' recusa; arquivo que sumiu e' 404 (sem o caminho do disco, que
 * vinha na mensagem do sistema); o resto (CBZ truncado, senha) e' problema do arquivo.
 */
export function fileProblem(err: unknown): { status: 403 | 404 | 422; message: string } {
  const { message, code } = err as NodeJS.ErrnoException;
  if (/fora da biblioteca/.test(message)) return { status: 403, message: `acesso negado: ${message}` };
  if (code === 'ENOENT') return { status: 404, message: 'arquivo não encontrado: ele foi movido ou apagado da biblioteca' };
  return { status: 422, message };
}

/**
 * O Buffer da pagina como corpo, sem copiar: `new Uint8Array(buf)` duplicava
 * cada imagem (centenas de KB) so' para agradar o tipo de `Response`.
 */
const asBody = (buf: Buffer): Uint8Array<ArrayBuffer> =>
  new Uint8Array(buf.buffer as ArrayBuffer, buf.byteOffset, buf.byteLength);

const text = (message: string, status: number): Response => new Response(message, { status });

/** Onde esta' uma pagina: biblioteca local e edicao OPDS baixada falam a mesma lingua. */
export interface PageSource {
  kind: 'dir' | 'zip' | 'cbz' | 'rar' | 'cbr' | 'pdf' | 'epub';
  /** pasta ou arquivo, ja' conferido por quem chama */
  base: string;
  names: string[];
}

/** Resposta HTTP de uma pagina de pasta, CBZ, CBR ou PDF. */
export async function pageResponse({ kind, base, names }: PageSource, index: number): Promise<Response> {
  const name = names[index];
  if (!name) return text('página inexistente', 404);
  // sem `Access-Control-Allow-Origin: *`: o token e' so' o caminho em base64,
  // e um site qualquer no browser adivinharia `D:\Manga\...` e leria a
  // biblioteca. O middleware ja' libera a origem do app (o <img> do leitor
  // carrega com `crossorigin=anonymous`, entao manda `Origin`).
  const headers = {
    'Content-Type': MIME[extname(name).toLowerCase()] ?? 'application/octet-stream',
    'Cache-Control': 'public, max-age=3600',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };
  if (kind === 'dir') return new Response(Bun.file(assertInsideLibrary(join(base, name))), { headers });
  try {
    if (kind === 'pdf') {
      const png = await pdfPageImage(base, index);
      // PDF de texto nativo nao tem bitmap para extrair; rasterizar exigiria
      // canvas nativo, que custaria binario por plataforma no sidecar
      return png ? new Response(png, { headers }) : text('esta página do PDF é texto, não imagem', 415);
    }
    if (kind === 'rar' || kind === 'cbr') return new Response(await readRarEntry(base, name), { headers });
    const entry = (await readZipIndex(base)).find((e) => e.name === name);
    if (!entry) return text('página inexistente no arquivo', 404);
    return new Response(asBody(await readZipEntry(base, entry)), { headers });
  } catch (err) {
    // zip bomb, ZIP64, senha ou arquivo truncado: problema do arquivo, nao do servidor
    const { status, message } = fileProblem(err);
    return text(`página indisponível: ${message}`, status);
  }
}
