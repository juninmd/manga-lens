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

const PORT = 7700 + Math.floor(Math.random() * 200);
const BASE = `http://127.0.0.1:${PORT}`;
const SERIES = 'Obra E2E';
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
  await page.close();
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

async function openSeries(page) {
  // foco + Enter em vez de clique: o trilho lateral expande sob o ponteiro e,
  // conforme a fonte/viewport do runner, cobre o card (o clique cai no trilho)
  const card = page.locator('.ml-card', { hasText: SERIES }).first();
  await card.focus();
  await page.keyboard.press('Enter');
  await page.locator('.ml-series .ml-chapter').first().waitFor();
}

async function openReader(page) {
  await openSeries(page);
  await page.locator('.ml-series .ml-chapter-open').first().click();
  await page.locator('.ml-reader.is-open').waitFor();
  await page.waitForFunction(() => {
    const img = document.querySelector('.ml-reader.is-open .ml-sheet img');
    return img?.complete && img.naturalWidth > 0;
  });
}

describe('catalogo', () => {
  test('lista a obra da biblioteca local e abre o painel com os capitulos', async () => {
    const { page, context, errors } = await open();
    await page.locator('.ml-card', { hasText: SERIES }).first().waitFor({ timeout: 20_000 });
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
