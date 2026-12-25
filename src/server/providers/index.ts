import { HttpError } from '../http.ts';
import { config } from '../config.ts';
import { plain } from '../../shared/text.ts';
import { mangadex } from './mangadex.ts';
import { mangapill } from './mangapill.ts';
import { weebcentral } from './weebcentral.ts';
import { local } from './local.ts';
import { archive } from './archive.ts';
import { gutenberg } from './gutenberg.ts';
import { readallcomics } from './readallcomics.ts';
import { createMadaraProvider, madaraSites } from './madara.ts';
import { createThemesiaProvider } from './themesia.ts';
import { builtinThemesiaSites } from './sites.ts';
import { hqnow } from './hqnow.ts';
import { mangakatana } from './mangakatana.ts';
import { komiku } from './komiku.ts';
import { createOpdsProvider, opdsCatalogs } from './opds.ts';
import type { ContentType, Provider, SearchFilters, SeriesCard } from './types.ts';

export const providers: Provider[] = [
  mangadex,
  weebcentral,
  mangapill,
  readallcomics,
  hqnow,
  mangakatana,
  komiku,
  ...madaraSites().map(createMadaraProvider),
  ...builtinThemesiaSites.map(createThemesiaProvider),
  archive,
  gutenberg,
  ...opdsCatalogs().map(createOpdsProvider),
  local,
];

export const enabledProviders = (contentType?: ContentType): Provider[] =>
  providers
    .filter((p) => p.kind === 'online' || config.localRoots.length > 0)
    // a biblioteca local e' mista (manga em CBZ, HQ em CBR, livro em PDF/EPUB):
    // descarta-la pelo tipo declarado do provider escondia o acervo inteiro fora
    // da aba Manga. Quem decide e' o card, e searchAll ja' filtra card a card.
    .filter((p) => !contentType || p.mixed || p.contentType === contentType);

export function getProvider(id: string): Provider {
  const p = providers.find((x) => x.id === id);
  // 404 e' do cliente (link velho, fonte removida), nao falha do servidor
  if (!p) throw new HttpError(`provider desconhecido: ${id}`, 404);
  return p;
}

export interface AggregatedSearch {
  items: SeriesCard[];
  errors: { provider: string; message: string }[];
  perProvider: Record<string, number>;
  /** Fontes puladas por terem falhado ha' pouco (ver `cooldownUntil`). */
  skipped: string[];
  /** Alguma fonte ainda tem (ou pode ter) resultado na pagina seguinte. */
  hasMore: boolean;
}

/**
 * Fonte que caiu (dominio morto, Cloudflare, 5xx) fica fora das buscas padrao
 * por um tempo: sem isso cada busca esperava os mesmos sites mortos ate' o
 * prazo e enchia a tela com o mesmo erro. Escolhida explicitamente, sempre roda.
 */
const COOLDOWN_MS = 10 * 60_000;
const cooldownUntil = new Map<string, number>();

/** Para testes: esquece as fontes em pausa. */
export function resetProviderCooldown(): void {
  cooldownUntil.clear();
}

/**
 * Chave de titulo para juntar a mesma obra vinda de sites diferentes. O mesmo
 * manga so' costuma divergir na pontuacao — "NARUTO" vs "Naruto", travessao vs
 * hifen, apostrofo curvo vs reto, ":" vs " - ".
 *
 * De proposito NAO remove parenteses nem subtitulo: "Naruto (Color)" e
 * "Naruto - Digital Colored Comics" sao edicoes distintas, e doujinshi como
 * "Naruto - Rocket (Doujinshi)" e' outra obra. Juntar isso seria perder material.
 */
function titleKey(title: string): string {
  return plain(title)
    .replace(/[‘’ʼ]/g, "'") // apostrofo curvo -> reto
    .replace(/[:‐-―-]+/g, ' ') // ":" e a familia do travessao -> espaco
    // letra e numero de qualquer alfabeto: so' com a-z, "星の図書館" virava chave vazia e sumia da
    // busca. `\p{M}` guarda o dakuten que o NFD separa ("バ" nao e' "パ").
    .replace(/[^\p{L}\p{N}\p{M}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Entre duas entradas da mesma obra, a que tem mais material vira a principal. */
const richness = (c: SeriesCard): number =>
  (c.cover ? 4 : 0) + (c.description ? 2 : 0) + (c.tags?.length ? 1 : 0);

/**
 * Junta a mesma obra publicada em varios sites num card so', guardando cada
 * origem em `sources`. Sem isso uma busca por "naruto" devolve o mesmo titulo
 * quatro vezes e empurra o resto do catalogo para fora da primeira pagina.
 */
function mergeDuplicates(items: SeriesCard[]): SeriesCard[] {
  const groups = new Map<string, SeriesCard[]>();
  const order: string[] = [];
  for (const item of items) {
    const key = titleKey(item.title);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(item);
    else {
      groups.set(key, [item]);
      order.push(key);
    }
  }

  return order.map((key) => {
    const group = groups.get(key)!;
    // o mesmo provider pode repetir a obra na propria lista: uma origem por site
    const seen = new Set<string>();
    const sources = group
      .filter((c) => !seen.has(c.provider) && seen.add(c.provider))
      .map((c) => ({ provider: c.provider, id: c.id, title: c.title }));
    const primary = [...group].sort((a, b) => richness(b) - richness(a))[0]!;
    return { ...primary, sources };
  });
}

/** Busca em N providers em paralelo; provider que cai vira aviso, nao erro fatal. */
export async function searchAll(ids: string[], filters: SearchFilters): Promise<AggregatedSearch> {
  const now = Date.now();
  const skipped: string[] = [];
  const chosen = ids.length
    ? ids.map(getProvider)
    : enabledProviders(filters.contentType).filter((p) => {
        const paused = (cooldownUntil.get(p.id) ?? 0) > now;
        if (paused) skipped.push(p.id);
        return !paused;
      });
  // um site fora do ar segurava a busca inteira ate' o timeout+retries dele
  // (~60s) e o cliente via "servidor indisponivel"; passado o prazo, devolve o
  // que respondeu e marca o resto como esgotado
  const deadlineMs = config.searchTimeoutMs;
  const settled = await Promise.allSettled(
    chosen.map((p) => {
      // timer limpo quando o provider responde: sem isso cada busca deixava N
      // timers de 10s vivos (e segurava o loop nos testes)
      let timer: ReturnType<typeof setTimeout> | undefined;
      const controller = new AbortController();
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error(`tempo esgotado (${Math.round(deadlineMs / 1000)}s)`));
        }, deadlineMs);
      });
      return Promise.race([p.search({ ...filters, signal: controller.signal }).finally(() => clearTimeout(timer)), deadline]);
    }),
  );

  const items: SeriesCard[] = [];
  const errors: AggregatedSearch['errors'] = [];
  const perProvider: Record<string, number> = {};
  let hasMore = false;

  settled.forEach((r, i) => {
    const provider = chosen[i]!;
    if (r.status === 'fulfilled') {
      cooldownUntil.delete(provider.id);
      // safety net: provider misto (ex. biblioteca local com mangá + livro)
      // pode devolver card de outro tipo — o card decide, provider e' so' o default
      const filtered = filters.contentType
        ? r.value.items.filter((it) => (it.contentType ?? provider.contentType) === filters.contentType)
        : r.value.items;
      perProvider[provider.id] = filtered.length;
      // sem total declarado, so' uma pagina vazia diz que acabou
      const seen = (filters.page ?? 1) * (filters.limit ?? 24);
      if (r.value.total === undefined ? r.value.items.length : seen < r.value.total) hasMore = true;
      items.push(...filtered);
    } else {
      perProvider[provider.id] = 0;
      // so' fontes online entram em pausa: a biblioteca local nao "cai"
      if (provider.kind === 'online') cooldownUntil.set(provider.id, now + COOLDOWN_MS);
      errors.push({ provider: provider.id, message: String(r.reason?.message ?? r.reason) });
    }
  });

  // Intercala os providers para nenhum monopolizar o topo da grade.
  const byProvider = new Map<string, SeriesCard[]>();
  for (const it of mergeDuplicates(items)) {
    const arr = byProvider.get(it.provider) ?? [];
    arr.push(it);
    byProvider.set(it.provider, arr);
  }
  const interleaved: SeriesCard[] = [];
  const lists = [...byProvider.values()];
  for (let i = 0; lists.some((l) => l.length > i); i++) {
    for (const l of lists) if (l[i]) interleaved.push(l[i]!);
  }

  return { items: interleaved, errors, perProvider, skipped, hasMore };
}

export type { ContentType, Provider, SearchFilters, SeriesCard };
