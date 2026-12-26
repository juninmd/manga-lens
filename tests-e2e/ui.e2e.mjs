/**
 * Testes de interface (Playwright) dos fluxos principais, sem rede: o catalogo
 * usa so' a biblioteca local montada aqui, e o resto da API que iria a sites de
 * terceiro e' respondido pelo proprio teste. Deterministico o bastante para o CI.
 *
 * Uso: bun run e2e
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const PORT = Number(process.env.E2E_PORT) || 7700 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const SERIES = 'Obra E2E';
const BOOK = 'Coração de Papel';
const LONG = 'Obra Longa';
const LONG_PAGES = 60;
let root;
let server;
let browser;

/** Paginas PNG com texto grande, geradas pelo proprio Chromium. */
async function makeLibrary(dir) {
  const page = await browser.newPage({ viewport: { width: 600, height: 900 } });
  for (const chapter of ['Capitulo 01', 'Capitulo 02']) {
    const folder = join(dir, SERIES, chapter);
    await mkdir(folder, { recursive: true });
    for (let i = 1; i <= 3; i++) {
      await page.setContent(
        `<div style="width:600px;height:900px;background:#fff;display:grid;place-items:center;font:700 60px sans-serif">${chapter} P${i}</div>`,
      );
      await writeFile(join(folder, `${String(i).padStart(3, '0')}.png`), await page.screenshot());
    }
  }
  // capitulo comprido: mais miniaturas do que cabem no filme do rodape
  const long = join(dir, LONG, 'Capitulo 01');
  await mkdir(long, { recursive: true });
  const blank = await page.screenshot();
  for (let i = 1; i <= LONG_PAGES; i++) await writeFile(join(long, `${String(i).padStart(3, '0')}.png`), blank);
  await page.close();
  // paragrafos de sobra: o livro precisa rolar para "chegou ao fim" fazer sentido
  const body = Array.from({ length: 60 }, (_, i) => `Paragrafo ${i + 1} do livro, com texto suficiente para ocupar mais de uma linha na tela.`).join('\n\n');
  await writeFile(join(dir, `${BOOK}.md`), `# Um\n\n${body}\n\n# Dois\n\n${body}\n`);
}

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${BASE}/api/providers`)).ok) return;
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('servidor nao subiu');
}

before(async () => {
  // CHROMIUM_PATH: navegador ja' instalado fora do cache do Playwright (sandbox, maquina sem download)
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  root = await mkdtemp(join(tmpdir(), 'manga-lens-e2e-'));
  await makeLibrary(join(root, 'lib'));
  server = spawn('bun', ['src/server/index.ts'], {
    env: { ...process.env, PORT: String(PORT), LOCAL_LIBRARY: join(root, 'lib'), CACHE_DIR: join(root, 'cache'), IMAGE_CACHE_MB: '0' },
    stdio: 'ignore',
  });
  await waitForServer();
});

after(async () => {
  await browser?.close();
  server?.kill();
  if (root) await rm(root, { recursive: true, force: true });
});

/** Pagina nova com a API de terceiros respondida aqui: busca so' na biblioteca local. */
async function open() {
  // o espelho em disco devolveria o progresso e os lidos do teste anterior
  await fetch(`${BASE}/api/state`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { version: 1 } }) });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.host !== `127.0.0.1:${PORT}`) return route.abort();
    if (url.pathname === '/api/search') {
      url.searchParams.set('providers', 'local');
      return route.continue({ url: url.href });
    }
    if (url.pathname === '/api/tags') return route.fulfill({ json: [] });
    if (url.pathname === '/api/version') return route.fulfill({ status: 503, body: 'offline' });
    if (url.pathname === '/api/ai/health') return route.fulfill({ json: { ok: false, error: 'offline', baseUrl: '' } });
    return route.continue();
  });
  await page.goto(BASE);
  return { page, context, errors };
}

async function openSeries(page, title = SERIES) {
  // foco + Enter no link real do card: o trilho lateral expande sob o ponteiro e
  // cobriria o card no clique; o titulo e' link de navegacao (Enter/middle-click)
  const link = page.locator('.ml-card', { hasText: title }).first().locator('a.ml-card-link');
  await link.focus();
  await page.keyboard.press('Enter');
  await page.locator('.ml-series .ml-chapter').first().waitFor();
}

async function openReader(page, title = SERIES) {
  await openSeries(page, title);
  await page.locator('.ml-series .ml-chapter-open').first().click();
  await page.locator('.ml-reader.is-open').waitFor();
  await page.waitForFunction(() => {
    const img = document.querySelector('.ml-reader.is-open .ml-sheet img');
    return img?.complete && img.naturalWidth > 0;
  });
}

describe('catálogo', () => {
  test('lista a obra da biblioteca local e abre o painel com os capitulos', async () => {
    const { page, context, errors } = await open();
    await page.locator('.ml-card', { hasText: SERIES }).first().waitFor({ timeout: 20_000 });
    const link = page.locator('.ml-card', { hasText: SERIES }).first().locator('a.ml-card-link');
    assert.equal(await link.count(), 1);
    assert.match((await link.getAttribute('href')) ?? '', /^#\/s\/local\//);
    await openSeries(page);
    assert.equal(await page.locator('.ml-series .ml-chapter').count(), 2);
    assert.match(await page.locator('.ml-series h2').innerText(), /Obra E2E/);
    assert.deepEqual(errors, []);
    await context.close();
  });
});

describe('leitor', () => {
  test('abre o capitulo, vira a pagina e grava o progresso', async () => {
    const { page, context, errors } = await open();
    await openReader(page);
    const label = page.locator('.ml-page-label');
    assert.match(await label.innerText(), /1\s*\/\s*3/);
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => /2\s*\/\s*3/.test(document.querySelector('.ml-page-label')?.textContent ?? ''));
    // Esc sai do leitor; o painel da obra oferece continuar de onde parou
    await page.keyboard.press('Escape');
    await page.locator('.ml-reader.is-open').waitFor({ state: 'detached', timeout: 5_000 }).catch(() => undefined);
    assert.equal(await page.locator('.ml-reader.is-open').count(), 0);
    // persist() grava com debounce: espera o progresso aparecer no storage
    await page.waitForFunction(() => /"page":1\b/.test(localStorage.getItem('manga-lens:v1') ?? ''), null, { timeout: 5_000 });
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('filme baixa so as miniaturas que aparecem, inclusive ao rolar ate o fim', async () => {
    const { page, context, errors } = await open();
    await openReader(page, LONG);
    const ready = () => page.evaluate(() => [...document.querySelectorAll('.ml-thumb img')].map((i) => i.complete && i.naturalWidth > 0));
    const visible = (first, last) =>
      page.waitForFunction(
        ([a, b]) => [...document.querySelectorAll('.ml-thumb img')].slice(a, b).every((i) => i.complete && i.naturalWidth > 0),
        [first, last],
        { timeout: 10_000 },
      );
    await visible(0, 8);
    await page.waitForLoadState('networkidle');
    const opened = (await ready()).filter(Boolean).length;
    assert.ok(opened < LONG_PAGES / 2, `abrir o capitulo baixou ${opened} de ${LONG_PAGES} miniaturas`);
    await page.evaluate(() => document.querySelector('.ml-film').scrollTo({ left: 1e6 }));
    await visible(LONG_PAGES - 8, LONG_PAGES);
    await page.locator('.ml-thumb').last().click();
    await page.waitForFunction((n) => document.querySelector('.ml-page-label')?.textContent?.startsWith(`${n} `), LONG_PAGES);
    assert.equal((await ready())[LONG_PAGES / 2], false, 'miniatura do meio, nunca vista, foi baixada');
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('progresso por capítulo aparece na obra e em continuar lendo', async () => {
    const { page, context, errors } = await open();
    await openReader(page);
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(
      () => {
        const progress = JSON.parse(localStorage.getItem('manga-lens:v1') ?? '{}').progress ?? {};
        return Object.values(progress).some((p) => p.page === 1 && p.pages === 3);
      },
      null,
      { timeout: 5_000 },
    );
    await page.keyboard.press('Escape');
    await page.locator('.ml-series.is-open').waitFor();
    await page.waitForFunction(() => document.querySelector('.ml-series .ml-chapter.is-current small')?.textContent?.includes('lido até 2/3 (67%)'));
    await page.locator('.ml-series .ml-chapter.is-current .ml-chapter-check').click();
    await page.waitForFunction(() => document.querySelector('.ml-read-progress')?.getAttribute('aria-valuenow') === '50');
    await page.goto(BASE);
    const bar = page.locator('.ml-resume-progress').first();
    await bar.waitFor({ timeout: 20_000 });
    assert.equal(await bar.getAttribute('aria-valuenow'), '67');
    assert.match(await page.locator('.ml-resume small').first().innerText(), /2\/3 · 67%/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('home mostra o destaque e o botao retoma a leitura', async () => {
    const { page, context, errors } = await open();
    await page.locator('.ml-card').first().waitFor({ timeout: 20_000 });
    await page.locator('.ml-hero').waitFor();
    assert.match(await page.locator('.ml-hero').innerText(), /Só mais um capítulo/);
    await openReader(page);
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(
      () => {
        const progress = JSON.parse(localStorage.getItem('manga-lens:v1') ?? '{}').progress ?? {};
        return Object.values(progress).some((p) => p.page === 1 && p.pages === 3);
      },
      null,
      { timeout: 5_000 },
    );
    await page.keyboard.press('Escape');
    await page.goto(BASE);
    const cta = page.locator('.ml-hero-cta');
    await page.waitForFunction(() => document.querySelector('.ml-hero-cta')?.textContent?.includes('Continuar lendo'));
    await cta.click();
    await page.locator('.ml-reader.is-open').waitFor();
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('? mostra os atalhos e Esc fecha so a lista', async () => {
    const { page, context } = await open();
    await openReader(page);
    await page.keyboard.press('Shift+Slash');
    await page.locator('.ml-help').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.ml-help').count(), 0);
    assert.equal(await page.locator('.ml-reader.is-open').count(), 1);
    await context.close();
  });
});

describe('janelas globais', () => {
  test('Ctrl+K abre a paleta e Esc fecha', async () => {
    const { page, context } = await open();
    await page.locator('.ml-card').first().waitFor({ timeout: 20_000 });
    await page.keyboard.press('Control+k');
    await page.locator('.ml-pal-input').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.ml-pal-input').count(), 0);
    await context.close();
  });

  test('preferencia ligada nas configuracoes sobrevive ao recarregar', async () => {
    const { page, context } = await open();
    await page.locator('.ml-card').first().waitFor({ timeout: 20_000 });
    await page.keyboard.press('Control+,');
    const sw = page.getByRole('switch', { name: 'Traduzir ao abrir' });
    assert.equal(await sw.getAttribute('aria-checked'), 'false');
    await sw.click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400); // debounce do persist
    await page.reload();
    await page.locator('.ml-card').first().waitFor({ timeout: 20_000 });
    await page.keyboard.press('Control+,');
    assert.equal(await page.getByRole('switch', { name: 'Traduzir ao abrir' }).getAttribute('aria-checked'), 'true');
    await context.close();
  });
});
describe('opcoes e IA', () => {
  test('modelo de OCR que nao baixa para a traducao com aviso, em vez de travar em 0%', async () => {
    const { page, context, errors } = await open();
    let requests = 0;
    await page.route('**/api/tessdata/**', (route) => {
      requests++;
      return route.fulfill({ status: 502, body: 'sem rede' });
    });
    await openReader(page);
    await page.getByRole('button', { name: 'Traduzir', exact: true }).click();
    await page.getByText(/o modelo de OCR \(.+\) não carregou/).first().waitFor({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Traduzir', exact: true }).waitFor();
    // um lote so' (pool de workers x 3 modelos do idioma padrao): para na
    // primeira pagina, sem repetir nas outras. O tamanho do pool depende dos
    // nucleos da maquina (teto 4), entao o limite acompanha o navegador.
    const cores = await page.evaluate(() => navigator.hardwareConcurrency || 4);
    const workers = Math.min(4, Math.max(1, cores - 1));
    assert.ok(requests <= workers * 3, `${requests} pedidos do modelo (limite ${workers * 3})`);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('popover de opcoes do leitor troca o modo de traducao', async () => {
    const { page, context, errors } = await open();
    await openReader(page);
    await page.locator('#ml-btn-options').click();
    await page.locator('.ml-popover .ml-segmented-btn', { hasText: 'Tradutor Web' }).waitFor();
    await page.locator('.ml-popover .ml-segmented-btn', { hasText: 'IA (contexto)' }).click();
    await page.waitForFunction(() => document.querySelector('.ml-popover .ml-segmented-btn.is-active')?.textContent?.includes('IA (contexto)'));
    assert.ok(await page.locator('.ml-popover', { hasText: 'Provedor de IA' }).count());
    assert.ok(await page.locator('.ml-popover-foot', { hasText: 'atalhos' }).count());
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('gaveta de IA abre pelo catalogo, mostra os provedores e fecha com Esc', async () => {
    const { page, context, errors } = await open();
    await page.locator('.ml-card').first().waitFor({ timeout: 20_000 });
    await page.evaluate(() => document.querySelector('[data-act="ai"]')?.click());
    await page.locator('.ml-ai-drawer.is-open').waitFor();
    await page.locator('#ai-drawer-content select, #ai-drawer-content button').first().waitFor();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.ml-ai-drawer.is-open'));
    assert.deepEqual(errors, []);
    await context.close();
  });
});

describe('regressoes de uso', () => {
  const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('manga-lens:v1') ?? '{}'));

  test('backup importado continua valendo depois de recarregar', async () => {
    const { page, context, errors } = await open();
    await openSeries(page);
    await page.locator('.ml-series .ml-chapter-check').first().click();
    await page.waitForFunction(() => /"read":\{"local:[^}]+\["/.test(localStorage.getItem('manga-lens:v1') ?? ''));
    const backup = { version: 1, exportedAt: new Date().toISOString(), store: { ...(await stored(page)), read: {}, favorites: {} } };
    // o espelho em disco precisa ter recebido o estado "novo" que o backup vai desfazer
    await page.waitForResponse((r) => r.url().endsWith('/api/state') && r.request().method() === 'POST');
    page.on('dialog', (d) => void d.accept());
    const reloaded = page.waitForEvent('load');
    await page.locator('input[type="file"]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    await reloaded;
    await page.locator('.ml-card').first().waitFor({ timeout: 20_000 });
    assert.deepEqual(Object.values((await stored(page)).read ?? {}).flat(), []);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('gaveta de filtros fica por cima do trilho e cabe na largura', async () => {
    const { page, context, errors } = await open();
    await page.locator('.ml-card').first().waitFor({ timeout: 20_000 });
    await page.locator('[data-act="filters"]').click();
    await page.locator('.ml-drawer.is-open').first().waitFor();
    await page.waitForFunction(() => document.querySelector('.ml-drawer.is-open').getBoundingClientRect().left >= 0);
    const seen = await page.evaluate(() => {
      const drawer = document.querySelector('.ml-drawer.is-open');
      const body = drawer.querySelector('.ml-drawer-body');
      return { onTop: drawer.contains(document.elementFromPoint(20, 200)), overflow: body.scrollWidth - body.clientWidth };
    });
    assert.deepEqual(seen, { onTop: true, overflow: 0 });
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('leitor: tira mantem a pagina e espaco aciona o botao com foco', async () => {
    const { page, context, errors } = await open();
    await openReader(page);
    const label = (n) => page.waitForFunction((want) => document.querySelector('.ml-page-label')?.textContent?.startsWith(`${want} /`), n);
    await page.keyboard.press('ArrowDown');
    await label(2);
    await page.locator('#ml-btn-options').focus();
    await page.keyboard.press('Space');
    await page.locator('.ml-popover').first().waitFor();
    await label(2);
    await page.locator('.ml-reader .ml-group button', { hasText: 'tira' }).first().click();
    await page.waitForTimeout(400);
    await label(2);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('livro: Esc fecha so as opcoes, chegar ao fim marca lido e o favorito vai para a aba Livro', async () => {
    const { page, context, errors } = await open();
    await page.locator('.ml-typetab-livro').click();
    await page.locator('.ml-search').fill('coracao');
    await openSeries(page, BOOK);
    await page.locator('.ml-series button', { hasText: 'favoritar' }).click();
    await page.locator('.ml-series .ml-chapter-open').first().click();
    await page.locator('.ml-book-p').first().waitFor();
    await page.locator('[popovertarget="ml-book-options"]').click();
    await page.locator('#ml-book-options:popover-open').waitFor();
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#ml-book-options:popover-open'));
    assert.equal(await page.locator('.ml-book.is-open').count(), 1);
    assert.deepEqual((await stored(page)).read ?? {}, {});
    await page.evaluate(() => document.querySelector('.ml-book-page').scrollTo(0, 1e6));
    await page.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem('manga-lens:v1') ?? '{}').read ?? {}).flat().length === 1);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.ml-book.is-open'));
    const shelf = page.locator('[data-fav]', { hasText: BOOK });
    // recarregar sem a rota do painel: a home volta sem o filtro da busca
    await page.goto(BASE);
    await page.reload();
    await page.locator('.ml-card').first().waitFor({ timeout: 20_000 });
    assert.equal(await shelf.count(), 0);
    await page.locator('.ml-typetab-livro').click();
    await shelf.waitFor();
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('configuracoes no celular cabem na tela sem overflow horizontal', async () => {
    const { page, context, errors } = await open();
    await page.locator('.ml-card').first().waitFor({ timeout: 20_000 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.keyboard.press('Control+,');
    await page.locator('.ml-set-card').waitFor();
    const fit = await page.evaluate(() => {
      const panel = document.querySelector('.ml-set-panel');
      const body = document.querySelector('.ml-set-body');
      const rect = panel.getBoundingClientRect();
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        cols: getComputedStyle(body).gridTemplateColumns.split(' ').filter(Boolean).length,
        panelWidth: Math.round(rect.width),
        panelScroll: panel.scrollWidth - panel.clientWidth,
      };
    });
    assert.equal(fit.overflow, 0);
    assert.equal(fit.cols, 1);
    assert.ok(fit.panelWidth >= 320, `painel estreito: ${fit.panelWidth}px`);
    assert.equal(fit.panelScroll, 0);
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('link quebrado avisa em vez de falhar calado', async () => {
    const { page, context, errors } = await open();
    await page.locator('.ml-card').first().waitFor({ timeout: 20_000 });
    for (const hash of ['#/r/local/%E0%A4%A', '#/r/local/bmFkYQ/bmFkYQ']) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await page.locator('.ml-toast.is-error').first().waitFor();
      await page.locator('.ml-toast-close').first().click();
      await page.waitForFunction(() => !document.querySelector('.ml-toast.is-error'));
    }
    assert.deepEqual(errors, []);
    await context.close();
  });

  test('paginação some em resultado único/vazio, ordem é explícita e rail mobile tem 5 destinos', async () => {
    const { page, context, errors } = await open();
    await page.locator('.ml-card').first().waitFor({ timeout: 20_000 });

    await page.locator('input.ml-search').fill('Obra E2E');
    await page.locator('input.ml-search').press('Enter');
    await page.waitForFunction(() => document.querySelector('.ml-status')?.textContent?.includes('1 resultado'));
    assert.equal(await page.locator('.ml-pager').count(), 0);

    await page.locator('input.ml-search').fill('obra inexistente');
    await page.locator('input.ml-search').press('Enter');
    await page.locator('.ml-empty').waitFor();
    assert.equal(await page.locator('.ml-pager').count(), 0);

    await page.locator('[data-act="filters"]').click();
    await page.locator('.ml-drawer.is-open').waitFor();
    const desc = page.locator('.ml-order-segmented [data-order="desc"]');
    const asc = page.locator('.ml-order-segmented [data-order="asc"]');
    assert.equal(await desc.getAttribute('aria-pressed'), 'true');
    await asc.click();
    await page.waitForFunction(() => document.querySelector('.ml-order-segmented [data-order="asc"]')?.classList.contains('is-active'));
    assert.equal(await asc.getAttribute('aria-pressed'), 'true');
    assert.equal(await desc.getAttribute('aria-pressed'), 'false');
    // paginação continua ausente depois de reordenar o resultado vazio
    assert.equal(await page.locator('.ml-pager').count(), 0);
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 390, height: 844 });
    const shell = await page.evaluate(() => {
      const badge = document.querySelector('.ml-ai-badge');
      const railItems = [...document.querySelectorAll('.ml-rail .ml-rail-item')].filter((el) => el.getClientRects().length > 0);
      const palette = document.querySelector('.ml-rail [data-nav="palette"]');
      return {
        rail: railItems.length,
        labels: railItems.every((el) => el.textContent?.trim().length),
        paletteVisible: palette ? getComputedStyle(palette).display !== 'none' : false,
        badgePosition: badge ? getComputedStyle(badge).position : 'missing',
      };
    });
    assert.ok(shell.rail <= 5, `rail mobile com ${shell.rail} destinos`);
    assert.equal(shell.labels, true);
    assert.equal(shell.paletteVisible, false);
    assert.equal(shell.badgePosition, 'static');
    assert.deepEqual(errors, []);
    await context.close();
  });
});
