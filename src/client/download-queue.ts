import { downloadChapter, humanizeError, type ChapterRef } from './api.ts';
import { el, toast } from './ui.ts';

/**
 * Fila de download de varios capitulos (CBZ). Um por vez — o servidor ja' baixa
 * 3 paginas em paralelo por capitulo; mais que isso parece ataque ao CDN da fonte.
 * Capitulo que falha nao para a fila: entra no resumo do fim.
 */

export const chapterLabel = (c: Pick<ChapterRef, 'number' | 'title' | 'id'>): string =>
  c.number ? `Cap. ${c.number}` : (c.title ?? c.id);

export interface QueueJob {
  provider: string;
  chapter: string;
  series: string;
  label: string;
}

export interface QueueResult {
  done: number;
  failed: { label: string; error: string }[];
  cancelled: boolean;
}

type Download = (job: QueueJob) => Promise<{ saved: string; pages: number } | { file: Blob; name: string }>;

/**
 * Roda a fila em ordem; `onStep` recebe o indice que comecou. Logica pura,
 * sem DOM, para dar para testar.
 */
export async function runQueue(
  jobs: QueueJob[],
  download: Download,
  opts: { signal?: AbortSignal; onStep?: (i: number) => void; onFile?: (file: Blob, name: string) => void } = {},
): Promise<QueueResult> {
  const result: QueueResult = { done: 0, failed: [], cancelled: false };
  for (let i = 0; i < jobs.length; i++) {
    if (opts.signal?.aborted) {
      result.cancelled = true;
      break;
    }
    const job = jobs[i]!;
    opts.onStep?.(i);
    try {
      const res = await download(job);
      if ('file' in res) opts.onFile?.(res.file, res.name);
      result.done++;
    } catch (err) {
      result.failed.push({ label: job.label, error: humanizeError(err) });
    }
  }
  return result;
}

/** Capitulos entre `fromId` e `toId` (inclusive, em qualquer ordem) na ordem da lista. */
export function chapterRange<C extends { id: string }>(chapters: C[], fromId: string, toId: string): C[] {
  const a = chapters.findIndex((c) => c.id === fromId);
  const b = chapters.findIndex((c) => c.id === toId);
  if (a < 0 || b < 0) return [];
  return chapters.slice(Math.min(a, b), Math.max(a, b) + 1);
}

function saveBlob(file: Blob, name: string): void {
  const url = URL.createObjectURL(file);
  const a = el('a', { href: url, download: name }) as HTMLAnchorElement;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

let running: AbortController | null = null;

export const queueRunning = (): boolean => running !== null;

/** Baixa os capitulos com um indicador fixo no canto (progresso + cancelar). */
export async function downloadChapters(series: string, chapters: ChapterRef[]): Promise<void> {
  if (running) return toast('ja existe um download em andamento');
  if (!chapters.length) return;
  const ctrl = new AbortController();
  running = ctrl;
  const text = el('span', { class: 'ml-dl-text', role: 'status', 'aria-live': 'polite' });
  const bar = el('i', {});
  const pill = el(
    'div',
    { class: 'ml-dl-queue' },
    el('div', { class: 'ml-dl-bar', 'aria-hidden': 'true' }, bar),
    text,
    el('button', { class: 'ml-btn ml-btn-sm ml-btn-ghost', onclick: () => ctrl.abort(), title: 'para depois do capitulo atual' }, 'cancelar'),
  );
  document.body.append(pill);
  const jobs = chapters.map((c) => ({ provider: c.provider, chapter: c.id, series, label: chapterLabel(c) }));
  try {
    const res = await runQueue(jobs, downloadChapter, {
      signal: ctrl.signal,
      onStep: (i) => {
        text.textContent = `baixando ${i + 1}/${jobs.length}: ${jobs[i]!.label}`;
        bar.style.width = `${Math.round((i / jobs.length) * 100)}%`;
      },
      onFile: saveBlob,
    });
    const fail = res.failed.length ? `, ${res.failed.length} falharam (${res.failed.map((f) => f.label).join(', ')})` : '';
    const how = res.cancelled ? 'download cancelado' : 'download concluido';
    toast(`${how}: ${res.done} de ${jobs.length} capitulos${fail}`, res.failed.length ? 'error' : 'info');
  } finally {
    running = null;
    pill.remove();
  }
}
