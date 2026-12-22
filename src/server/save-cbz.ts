import { mkdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { config } from './config.ts';
import { buildStoredZip, imageExt, safeFileName, type ZipInput } from './zip-write.ts';

/** Nome da pagina dentro do CBZ: `001.jpg`, com zeros para a ordem alfabetica ser a de leitura. */
export const cbzPageName = (index: number, total: number, type: string): string =>
  `${String(index + 1).padStart(Math.max(3, String(total).length), '0')}${imageExt(type)}`;

/**
 * Entrega um capitulo como CBZ. Com `LOCAL_LIBRARY` configurada grava em
 * `<biblioteca>/<obra>/<capitulo>.cbz` e devolve o caminho; sem ela, o arquivo volta
 * como download para o navegador.
 */
export async function cbzResponse(files: ZipInput[], seriesName: string, labelName: string): Promise<Response> {
  const zip = buildStoredZip(files);
  const series = safeFileName(seriesName, 'obra');
  const label = safeFileName(labelName, 'capitulo');
  const root = config.localRoots[0];
  if (root) {
    const dir = join(root, series);
    await mkdir(dir, { recursive: true });
    const path = join(dir, `${label}.cbz`);
    // temporario + rename: queda no meio nao deixa um CBZ pela metade na biblioteca
    const tmp = `${path}.${process.pid}.tmp`;
    await Bun.write(tmp, zip);
    await rename(tmp, path);
    return Response.json({ saved: path, pages: files.length, bytes: zip.length });
  }
  return new Response(zip, {
    headers: {
      'Content-Type': 'application/vnd.comicbook+zip',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`${series} - ${label}.cbz`)}`,
    },
  });
}
