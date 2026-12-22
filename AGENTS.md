# AGENTS.md

MangaLens: reader and translator for manga, comics and books. Bun + Hono server, plain-DOM TypeScript client (no framework), Tauri v2 desktop shell. UI text, comments and commits are in Portuguese.

## Commands

```bash
bun install --frozen-lockfile
bun run dev                      # build client + server with --watch on PORT (7788)
bun run check                    # lint + typecheck + secrets + unit tests (the local gate)
bun test tests/sync.test.ts      # one file; add -t "name" for one test
bun run e2e                      # Playwright UI tests, local fixture library, no network
node --test --test-name-pattern="livro" tests-e2e/ui.e2e.mjs   # one e2e (run build:client first)
bun run commits                  # validates commit messages
bun run smoke                    # hits real providers; never in CI
bun run desktop                  # tauri dev (needs Rust); desktop:build for installers
```

- Preinstalled Chromium of another version: `CHROMIUM_PATH=/path/to/chromium bun run e2e`.
- Manual run with throwaway state: `LOCAL_LIBRARY=/tmp/lib CACHE_DIR=/tmp/cache PORT=7801 bun src/server/index.ts`.
- `public/` is generated from `src/client/`. Rebuild with `bun run build:client` before looking at a client change.

## How it fits together

```
browser / Tauri webview                      Bun server (loopback only)
main.ts  boot + hash router                  index.ts  every HTTP route
 ├ catalog.ts   #/          tabs, search  ──▶ providers/index.ts searchAll ─▶ providers/*.ts
 ├ series.ts    #/s/<prov>/<id>           ──▶ provider.series
 ├ reader.ts    #/r/<prov>/<id>/<chap>    ──▶ provider.pages ─▶ /api/img (signed proxy) or
 │   viewer.ts  zoom, spreads, strip              /api/local/page, /api/opds/page (archive-page.ts)
 │   ocr.ts     detect, read, paint       ──▶ /api/ai/translate ─▶ translators.ts | ai.ts
 └ book.ts      same route, text chapters ──▶ /api/book ─▶ provider.book
```

- **Search:** `searchAll` runs providers in parallel with a deadline, merges the same title across sites and reports `errors`, `skipped` and `hasMore`. A failing online source is paused for 10 minutes.
- **Page translation:** OCR runs in the browser (Tesseract, optional ONNX detector). The server only translates: `ai.ts` for LLMs (`translate-prompt.ts` holds the prompts, `series-memory.ts` the glossary), `translators.ts` for Google/MyMemory. The client letters the result on a canvas over the page.
- **Chapter kind:** `ChapterRef.text === true` opens `book.ts`; everything else opens `reader.ts`.
- **User state:** `state.ts` keeps one `store` in `localStorage` (`manga-lens:v1`). `state-mirror.ts` copies it to `<CACHE_DIR>/state.json` and merges it back on boot. `sync.ts` merges it with a shared folder.

## Where to change what

| Task | Files |
|---|---|
| New online source | `src/server/providers/` (interface in `types.ts`, register in `index.ts`). Madara/Themesia sites are one line in `sites.ts` |
| Local library: search, tabs, chapter numbers | `providers/local.ts`; formats in `zip.ts`, `rar.ts`, `pdf.ts`, `epub.ts`, `text-book.ts`, `comic-info.ts` |
| Favorites, progress, read marks, backup | `state.ts` + `mergePayloads` in `sync.ts` |
| Catalog filters, shelves, cards | `catalog.ts` |
| Reader controls and shortcuts | `reader.ts` (`readingControls`, `onKey`), options popover in `reader-settings.ts`, help list in `shortcuts.ts` |
| Balloon tooltip, chat, lens, narration | `reader-tooltip.ts`, `reader-chat.ts`, `lens.ts`, `reader-speech.ts` + `tts.ts` |
| Settings screen | `settings.ts` (+ `storage-settings.ts`, `ai-usage-settings.ts`, `manga-ocr-settings.ts`) |
| Side rail, command palette, theme | `chrome.ts`, `theme.ts` |
| CSS | `styles.css` (base) → `theme-v2.css` → `jobs.css`, loaded in that order. A rule that "does not work" is usually overridden in a later file |
| Env var | `src/server/config.ts`, `.env.example` (checked by `tests/docs-env.test.ts`) and the README table |
| Updates and installers | server `updater.ts`, `version.ts`; client `update.ts`, `update-flow.ts` |

## Reuse before writing

| Need | Use |
|---|---|
| Build DOM, toast, save a file, plural, labels | `el`, `toast`, `saveBlob`, `plural`, `langLabel`, `typeLabel` in `client/ui.ts` |
| Accent/case-insensitive comparison | `plain` in `shared/text.ts` |
| Chapter label; can it be downloaded? | `chapterLabel`, `canDownload` in `client/download-queue.ts` |
| Links to a series or chapter | `seriesHash`, `readerHash` in `client/main.ts` |
| Serve a page from folder/CBZ/CBR/PDF; map file errors to HTTP | `pageResponse`, `fileProblem` in `server/archive-page.ts` |
| Write or return a CBZ | `cbzResponse`, `cbzPageName` in `server/save-cbz.ts` |
| Cache something read from a file | `stampedCache` in `server/stamped.ts` (invalidates on mtime/size) |
| Fetch with retry, timeout and per-host limit | `httpFetch`, `fetchJson`, `fetchText` in `server/http.ts` |
| Parse HTML from a source | `server/scrape.ts`, `providers/html.ts` |

## Rules that are easy to break

- **Merging undoes deletions.** The mirror and the sync folder keep old copies, so removing something from `store` needs a tombstone in `store.removed` (`fav:`, `prog:`, `bm:`, `unread:`/`reread:`). Test the change by merging an old payload back.
- **The local library and OPDS mix manga, comics and books.** Decide the tab by the item's `contentType`, not by the provider's.
- **Paths:** anything that comes from a request goes through `assertInsideLibrary`. Error messages must not contain disk paths.
- **External images** leave the server only through `signUrl`/`/api/img`; the canvas needs CORS to read pixels.
- **Loopback guard** in `index.ts` checks `Host` and `Origin` (DNS rebinding, CSRF). Do not loosen it.
- **Keyboard:** `reader.ts` and `book.ts` listen on `document`. An overlay opened above them must stop propagation, and Esc closes one layer at a time.
- **UI text** uses Portuguese accents. Code comments have none by habit; both are fine. LLM prompts are covered by exact-match tests.

## Conventions

- Commits: `tipo(escopo): descricao`, with a type from `TYPES` in `scripts/check-commits.ts`.
- CI: `ci.yml` (lint, typecheck, secrets, tests, `build:client`, e2e) and `commits.yml`.
- Every bug fix gets a test: pure logic in `tests/`, focus/layout/reload behavior in `tests-e2e/`.
- PR screenshots go in `docs/evidence/`. `.workflow/` holds benchmark data used by scripts and linked from the README: do not delete it.
- No keys in the repo. `.env.example` has names and defaults only, and the secret scanner also flags fake keys in tests.

<!-- base-actions-main-policy -->
## GitHub Actions — padrão obrigatório (@main)

- Referencie as actions internas sempre pelo branch, nunca por SHA:
  - `uses: juninmd/base-actions/<action>@main`
  - `uses: juninmd/base-actions/.github/workflows/<arquivo>.yml@main`
- Não fixe `@<sha>` em `juninmd/base-actions`: a atualização é centralizada no
  `main` e passa a valer no próximo run.
- PRs cujos checks não iniciam por billing/spending limit são mesclados pelo bot central
  `juninmd/base-actions/.github/workflows/auto-merge-billing-blocked.yml`.
  Para impedir o merge automático de um PR, aplique a label `do-not-merge`.

## Gotchas

- OCR models (`*.traineddata`) and the ONNX detector are downloaded on first use into `CACHE_DIR`. Without network, put `eng.traineddata.gz` in `CACHE_DIR/tessdata` (npm `@tesseract.js-data/eng`) and point `AI_BASE_URL` at a stub OpenAI-compatible server to test the whole translation flow.
- The manga-ocr engine stays off until `bun run pin:manga-ocr` fills `manga-ocr-manifest.json`.
- `src-tauri/binaries/` is generated by `build:sidecar`. The sidecar receives `PARENT_PID` and exits with the app.
