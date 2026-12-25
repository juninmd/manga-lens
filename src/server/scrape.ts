import { decodeEntities } from './entities.ts';

export const stripTags = (s: string): string =>
  decodeEntities(s.replace(/<[^>]*>/g, ''))
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();

export function all(html: string, re: RegExp): RegExpExecArray[] {
  const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : `${re.flags}g`);
  const out: RegExpExecArray[] = [];
  let m: RegExpExecArray | null;
  while ((m = rx.exec(html))) {
    out.push(m);
    if (m.index === rx.lastIndex) rx.lastIndex++;
  }
  return out;
}

export const first = (html: string, re: RegExp): string | undefined => re.exec(html)?.[1]?.trim();

/** Fatia o HTML nos pontos onde `marker` casa — um bloco por card. */
export function chunks(html: string, marker: RegExp): string[] {
  const idx = all(html, marker).map((m) => m.index);
  return idx.map((start, i) => html.slice(start, idx[i + 1] ?? html.length));
}
