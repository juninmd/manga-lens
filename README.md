<div align="center">

<img src=".github/assets/icon.png" alt="Ícone do MangaLens: um livro aberto com uma lupa" width="96" height="96" />

# 📖 MangaLens

**Leia mangá, HQ e livro em qualquer idioma — a tradução aparece dentro do balão, na hora.**

App desktop que junta catálogo multi-provider, OCR local, tradução com contexto da obra
e um visualizador no estilo Picasa. Nada sai da sua máquina além do texto reconhecido.

[![CI](https://github.com/juninmd/manga-lens/actions/workflows/ci.yml/badge.svg)](https://github.com/juninmd/manga-lens/actions/workflows/ci.yml)
[![Release](https://github.com/juninmd/manga-lens/actions/workflows/release.yml/badge.svg)](https://github.com/juninmd/manga-lens/actions/workflows/release.yml)
![Bun](https://img.shields.io/badge/Bun-1.3-000?logo=bun&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)
![Biome](https://img.shields.io/badge/Biome-lint-60A5FA?logo=biome&logoColor=white)

<br/>

<img src=".github/assets/screenshots/home.png" alt="Tela principal do MangaLens com três obras da biblioteca local de teste" width="860" />

</div>

> Comece com `bun install` e `bun run dev`, depois abra http://localhost:7788. Nada sai da sua máquina além do texto reconhecido.

---

## 🧭 Sumário

| | |
|---|---|
| 🚀 [Rodando](#-rodando) · [Configuração de IA](#-configuração-de-ia) | comece por aqui |
| 🎬 [Tour](#-tour) | o que se vê na tela |
| 📚 [Catálogo](#-catálogo) · [Biblioteca local](#biblioteca-local) | de onde vêm as obras |
| 🔤 [OCR e tradução](#-ocr-e-tradução) · [Motores](#motores-de-tradução) | o coração do app |
| 🖼️ [Visualizador](#️-visualizador-estilo-picasa) · [Leitor de livro](#leitor-de-livro) | como se lê |
| 🔖 [Onde você parou](#-onde-você-parou) | progresso, marcadores, backup |
| ✅ [Verificação](#-verificação) · [Release](#release-automática) | qualidade e entrega |
| 🤝 [Contribuindo](#-contribuindo) · [Documentação](#-documentação) | regras e onde está a profundidade |
| 🔐 [Segurança](#-segurança) · [Licença](#-licença) | limites de confiança e termos |
| ⚠️ [Armadilhas](#armadilhas-já-pagas) · [Limites](#-limites-conhecidos) | o que já custou caro |

---

## ✨ O que ele faz

| | |
|---|---|
| 🔍 **Catálogo multi-provider** | 65 fontes online (61 de mangá, 3 de HQ e a de livros) em quatro idiomas, ~37 mil livros em domínio público (Project Gutenberg), mais a sua pasta — busca em paralelo, resultados intercalados |
| 📂 **Três abas** | Mangá, HQ e Livro, cada obra classificada pelo formato e pelo `ComicInfo.xml` |
| 👁️ **OCR na máquina** | detector neural de balões + Tesseract WASM; só o texto reconhecido vai para o LLM |
| 🎨 **Tradução letreirada** | composta *no lugar* do texto original, na cor do balão e na cor da tinta — não é caixa branca por cima |
| ⚡ **Capítulo inteiro** | fila em segundo plano com barra de progresso, três páginas em paralelo, seguindo pelos próximos capítulos |
| 🧠 **Memória da obra** | glossário de nomes com gênero (editável: o que você corrige fica fixado) e resumo das páginas anteriores, por obra e idioma |
| 📚 **Leitor de livro** | EPUB, TXT, Markdown, FB2 e PDF de texto, com tradução em prosa, modo bilíngue lado a lado, sumário e papel escuro/sépia/claro |
| 🖼️ **Visualizador Picasa** | zoom ancorado no cursor, arrasto com inércia, navegador em miniatura |
| ⚙️ **Configurações** | tela única (`Ctrl ,`) com tema, leitura, tradução, livros, dados (inclui o **armazenamento em disco**, com limpeza por área) e **atualização**; em IA, o **uso de tokens e o custo** por obra; a versão instalada fica sempre à vista |
| 🔄 **Atualiza sozinho** | a cada release o app baixa, confere o hash, instala e reabre na versão nova, com cada etapa na tela |
| 🔒 **Local por padrão** | progresso no `localStorage`, imagens por proxy assinado em HMAC, backup em `.json` |

---

## 🎬 Tour

<table>
<tr>
<td width="100%"><img src=".github/assets/screenshots/home.png" alt="Catálogo com três obras da biblioteca local de teste, com só a fonte local marcada" /><br/><b>Catálogo</b> &ndash; a busca percorre as fontes marcadas em <b>Fontes</b>; aqui, só a biblioteca local.</td>
</tr>
</table>

<table>
<tr>
<td width="50%"><img src=".github/assets/screenshots/reader-original.png" alt="Página de HQ de teste no leitor, com os balões em inglês" /><br/><b>Original</b> &ndash; a página como veio do arquivo.</td>
<td width="50%"><img src=".github/assets/screenshots/reader-translated.png" alt="A mesma página com os balões e a legenda em português, na letra e na cor do balão original" /><br/><b>Traduzido</b> &ndash; a fala letreirada dentro do balão; a onomatopeia desenhada fica como arte.</td>
</tr>
<tr>
<td width="50%"><img src=".github/assets/screenshots/books-shelf.png" alt="Aba Livro com títulos do Project Gutenberg em capas tipográficas" /><br/><b>Livros</b> &ndash; acervo em domínio público e a sua pasta, na aba <b>Livro</b>.</td>
<td width="50%"><img src=".github/assets/screenshots/book-bilingual.png" alt="Leitor de livro em papel sépia com o original à esquerda e a tradução à direita" /><br/><b>Bilíngue</b> &ndash; original e tradução lado a lado, parágrafo a parágrafo.</td>
</tr>
</table>

<table>
<tr>
<td width="100%"><img src=".github/assets/screenshots/reader-webtoon.png" alt="Leitor em modo tira (webtoon) com páginas empilhadas na vertical e o navegador em miniatura no canto direito" /><br/><b>Tira (webtoon)</b> &ndash; páginas empilhadas na vertical; o navegador em miniatura no canto mostra a posição no capítulo e permite saltar arrastando.</td>
</tr>
</table>

<sub>Capturas do app em modo web (`bun run dev`). A primeira usa a biblioteca local de teste, com fontes online desligadas. A HQ e a tira das capturas do leitor são sintéticas (desenhadas para o teste, sem obra real); a HQ foi traduzida pelo motor Google; o livro é <i>Dracula</i> (1897), em domínio público, vindo do Project Gutenberg.</sub>

## 🚀 Rodando

**Pré-requisitos:** Bun 1.3. Para `bun run desktop` e `desktop:build`, também Rust (`cargo`) e as dependências do Tauri v2 para o seu sistema.

```powershell
bun install             # dependências (bun.lock)
copy .env.example .env      # ajuste AI_PROVIDER / AI_MODEL / LOCAL_LIBRARY

# app desktop
bun run desktop             # tauri dev
bun run desktop:build       # instalador NSIS em src-tauri/target/release/bundle

# modo web (mesmo servidor, sem Tauri)
bun run dev                 # http://localhost:7788
```

O app escolhe uma porta livre para o sidecar e a entrega ao front pelo comando
`api_port`; o processo do servidor é morto junto com a janela.

### Primeiro uso

1. Aponte `LOCAL_LIBRARY` para uma pasta (ex.: `LOCAL_LIBRARY=D:\Mangas`); cada subpasta vira uma obra.
2. Rode `bun run dev` e abra http://localhost:7788. A saída inicial:

```text
client compilado (2 artefatos, 7 arquivos do tesseract, runtime ONNX)
manga-lens em http://localhost:7788
```

3. Em **Fontes**, deixe só a biblioteca local marcada; sem isso a busca vai para os sites.

### Como roda

```mermaid
flowchart LR
  Tauri["src-tauri: janela WebView2"] -->|sidecar + api_port| Srv["src/server/index.ts"]
  Front["src/client: catalog.ts, reader.ts"] -->|/api/search, /api/pages| Srv
  Srv --> Prov["src/server/providers/"]
  Front -->|/api/img assinada| Img["sign.ts: verifyUrl"]
  Srv --> Img
  Front -->|OCR local| OCR["src/client/ocr.ts + text-detector.ts"]
  Front -->|/api/ai/translate| AI["src/server/ai.ts + translators.ts"]
```

O front nunca fala direto com os sites: toda imagem passa por `/api/img`, com URL
**assinada em HMAC** e host em allowlist, conferida **a cada salto de redirect**. O
OCR roda na máquina (Tesseract WASM); só o texto reconhecido vai para o LLM.

---

## 📚 Catálogo

| Provider | Tipo | Filtros aplicados no upstream |
|---|---|---|
| **MangaDex** | API oficial | busca, idioma da tradução, idioma original, tags, status, demografia, classificação, ano, ordenação |
| **Weeb Central** | HTML | busca, tags (incluir/excluir), status, tipo, ordenação |
| **MangaPill** | HTML | busca, gênero, status, tipo |
| **MangaRead** (tema Madara) | HTML | busca, gênero, status, ordenação |
| **56 sites Madara + 24 MangaThemesia** | HTML | busca, capítulos e páginas; filtros variam por site |
| **MangaKatana** | HTML | busca e paginação |
| **HQ Now** | GraphQL | HQs em português, busca por título |
| **ReadAllComics** | HTML | busca de HQs |
| **Internet Archive** | API oficial | HQ da Golden Age em domínio público — ~2.060 edições de 81 séries |
| **Project Gutenberg** | API oficial (espelho no Internet Archive) | ~37 mil **livros** em domínio público, em EPUB — busca por título ou autor, idioma, ordenação |
| **Catálogo OPDS** | OPDS 1.x | o seu Komga, Kavita, Calibre/Calibre-Web ou qualquer biblioteca OPDS — busca, séries, HQ em CBZ/CBR/PDF e livro em EPUB |
| **Biblioteca local** | disco | pastas, `.cbz`/`.zip`, `.cbr`/`.rar`, `.pdf`, `.epub`, `.txt`, `.md`, `.fb2` |

A busca vai nos providers em paralelo e intercala os resultados; provider que cai
vira aviso na barra de status, não erro fatal. O que o provider não filtra no
upstream é filtrado no servidor (ano em faixa, tipo, tags excluídas).

**81 fontes novas foram integradas; 79 passaram pela leitura de imagens via proxy na validação de 30/09/2026.** Elf Toon (403) e Rizz Fables (CDN 526) estavam indisponíveis no teste final. Consulte a [lista completa e os resultados](docs/sources.md). Para repetir: `bun run smoke:sources` com o servidor aberto.

O provider **Madara** é genérico: um parser atende qualquer site que use esse tema
WordPress. Para somar outros, sem tocar em código:

```
MADARA_SITES=meusite|Meu Site|https://exemplo.org|pt-br;outro|Outro|https://outro.com|en
```

Cada site declarado vira um provider próprio, com o host já liberado no proxy de
imagem. Consulte [a configuração estendida](docs/sources.md#mais-sites-madara) para caminhos próprios e CDNs.

### Catálogo OPDS (Komga, Kavita, Calibre)

O servidor de biblioteca que você já usa entra como fonte, em todas as abas:

```
OPDS_CATALOGS=komga|Minha Komga|http://192.168.0.10:25600/opds/v1.2/catalog|usuario:senha|hq|en
```

Campos: `id|nome|URL do feed|usuario:senha|tipo|idioma` — credencial, tipo
(`manga`, `hq`, `livro`) e idioma dos scans são opcionais; vários catálogos vão
separados por `;`. Sem busca a aba abre a estante de **recentes** do catálogo; a
busca usa o OpenSearch dele. Série vira obra com uma edição por capítulo; HQ em
CBZ/CBR/PDF é baixada uma vez para `.cache/opds` (até 30 arquivos) e lida como a
biblioteca local; EPUB abre no leitor de livro. O **idioma** escolhe o modelo do
OCR — o OPDS quase nunca informa, e sem ele o scan seria lido como japonês
(catálogo de `hq` assume inglês).

> **Todo link do feed tem de ficar no servidor do catálogo**, inclusive a cada
> salto de redirect: a credencial vai em toda requisição, e um feed adulterado
> apontando para outro host a levaria junto. Capa e página saem por
> `/api/opds/cover` e `/api/opds/page`, porque o servidor costuma estar em `http`
> na rede local e o proxy de imagem só aceita `https`.

> **MangaRead bloqueia por volume.** Depois de algumas dezenas de requisições ele
> passa a responder **403** para o IP, e header de browser não contorna. Por isso
> a lista de capítulos é cacheada por 6 h. A busca mostra falhas por fonte, e
> o teste `smoke:sources` registra `403`/`429` como falha de disponibilidade.

> **O acervo do Archive é uma lista curada**, não a coleção inteira: a coleção
> `comics` é depósito aberto e devolve edição protegida enviada por usuário. Um
> título só entra se for domínio público **e** distintivo — nome genérico de uma
> palavra ("Beyond", "Attack") casa com centenas de itens sem relação, e nome ainda
> em uso por editora viva ("Strange Adventures") arrasta obra protegida. Para
> ampliar por conta própria: `ARCHIVE_SERIES=Serie Um;Serie Dois`.

> **Livros vêm do espelho do Project Gutenberg no Internet Archive** (coleção
> `gutenberg`). Diferente da coleção `comics`, ela é fechada: só entra o que o
> próprio Gutenberg publicou, e ele só publica obra em domínio público nos EUA —
> por isso não precisa de lista curada. O EPUB é baixado uma vez para
> `.cache/books` e cortado em capítulos **pelos títulos do texto**, não pelos
> arquivos do EPUB (que o Gutenberg parte por tamanho: 8 arquivos para os 148
> capítulos de <i>Dom Casmurro</i>). Literatura adulta do acervo só aparece com
> a classificação correspondente marcada no filtro.

### Biblioteca local

Aponte `LOCAL_LIBRARY` para uma ou mais pastas (separadas por `;`). Cada subpasta
vira uma obra; arquivos e subpastas viram capítulos.

| Formato | Vira | Observação |
|---|---|---|
| pasta de imagens | capítulo único | ordem natural (`2.jpg` antes de `10.webp`) |
| `.cbz` / `.zip` | capítulo | parser de ZIP próprio, sem dependência externa |
| `.cbr` / `.rar` | capítulo | aba **HQ** e leitura da esquerda para a direita |
| `.pdf` escaneado | obra na aba **Livro** | página extraída como bitmap e codificada em PNG no servidor, sem canvas nativo |
| `.pdf` de texto | obra na aba **Livro** | sem bitmap para mostrar: abre no [leitor de texto](#leitor-de-livro); o **sumário (marcadores) do PDF vira a lista de capítulos** — sem sumário, 10 páginas por capítulo — com as linhas remontadas em parágrafos |
| `.epub` | obra na aba **Livro** | abre no [leitor de texto](#leitor-de-livro), com título e autor do OPF e os nomes dos capítulos do sumário (`nav`/NCX) |
| `.txt` / `.md` / `.fb2` | obra na aba **Livro** | só na raiz da biblioteca (dentro da pasta de uma obra, `leia-me.txt` não vira capítulo); capítulos saem dos títulos do texto — "Capítulo 3", `##`, `<section>` |

Quando o arquivo traz **`ComicInfo.xml`** (o padrão que Calibre, Komga e Kavita
escrevem), o que ele *declara* vence o palpite pela extensão: série, número, ano,
sinopse, gêneros, idioma e o campo `Manga`, que define a aba e o sentido de leitura.
O que ele **omite** não decide nada — ler a ausência de `Manga` como "é HQ" mandava
todo CBZ para a aba errada.

Capítulo de fonte online pode ser baixado como CBZ: um por vez pelo botão do leitor,
ou vários pelo **baixar capítulos** do painel da obra (intervalo "do capítulo X ao Y",
com opção de só os não lidos). A fila roda um capítulo por vez, mostra o progresso no
canto e segue se um falhar. Com `LOCAL_LIBRARY` o arquivo vai para
`<biblioteca>/<obra>/` e abre offline; sem ela, o navegador salva cada capítulo.

---

## 🔤 OCR e tradução

> **Motor de mangá (experimental, só japonês).** Em Configurações › Geral › *Motor de OCR*,
> a opção **Mangá** lê cada balão com o [manga-ocr](https://github.com/kha-white/manga-ocr)
> em ONNX (decodificador BERT, `onnxruntime-web` num worker), no lugar do Tesseract; qualquer falha
> devolve o balão ao Tesseract. Os três arquivos (codificador, decodificador e vocabulário) só são
> servidos depois que `bun run pin:manga-ocr` grava revisão, SHA-256 e tamanho em
> `src/server/manga-ocr-manifest.json`; até lá o motor aparece como indisponível. A
> primeira leitura baixa ~100 MB. A medição de qualidade (CER) contra o Tesseract ainda
> não foi feita: o plano está em `.workflow/6-ocr-translation-research/research.md`.

**1. Detecção de balões** — duas fontes, fundidas:

- um **detector neural local** ([RT-DETR-v2 do comic-text-and-bubble-detector](https://huggingface.co/ogkalu/comic-text-and-bubble-detector),
  Apache-2.0, 11 MB int8) acha balão, texto em balão e **texto solto** (legenda,
  SFX, balão colorido), treinado em mangá, webtoon, manhua e HQ ocidental. Roda
  em WASM (`onnxruntime-web`) num Web Worker — a leitura não trava. O modelo é
  baixado uma vez pelo sidecar, preso num commit e **conferido por SHA-256**;
- a heurística de **manchas brancas fechadas** (componentes conexos) dá o
  formato exato e a cor de cada balão, que o letreiramento precisa.

Balão com um texto usa a máscara da heurística; balão que a heurística fundiu
com o vizinho é **dividido** pelas caixas do modelo; texto sem balão vira região
própria. Cada texto fica com a **menor** região que o contém: painel de fundo
claro (página colorida, webtoon pastel) também é uma mancha clara, e sem essa
regra o balão de dentro era repintado com a cor do painel. Sem o modelo (offline, ou o toggle **Detector neural** desligado nas
opções), a heurística trabalha sozinha.

**2. Reconhecimento** — cada texto é recortado da página pré-processada (2×,
cinza, contraste), com **tudo o que está fora do balão branqueado** (contorno e
arte vizinha viravam letras falsas), e reconhecido em PSM 6 (ou PSM 5 para
japonês vertical). Nas páginas com gabarito (`.workflow/5-competitive-quality`):
frases achadas 7/17 → 12/17, CER 0,56 → 0,35, 35% mais rápido.

**3. Tradução** — a **página inteira** vai num pedido só ao LLM, com os balões na
**ordem de leitura** (faixas de altura, da direita para a esquerda em mangá). O
prompt leva a **memória da obra** — glossário de nomes com gênero e um resumo das
últimas páginas *anteriores* (nunca das seguintes) — e regras de nome próprio e
gênero neutro quando o original não diz. A resposta devolve a tradução ancorada
por `id` e o que aprendeu na página, gravado em `.cache/series-memory`. Lixo de
OCR repetido (`●●●●…`) é cortado antes de chegar a qualquer motor.

**4. Letreiramento** — a tradução é **composta no lugar do texto original**, não
colada numa caixa branca por cima. Para cada balão o cliente:

- preenche os **buracos** da mancha detectada (as letras são furos dentro do
  branco) e usa esse interior como máscara, erodido 2 px para não cobrir o
  contorno do balão;
- repinta esse interior com a **cor amostrada do próprio balão** — apaga o
  texto original sem tocar na arte em volta;
- amostra a **cor da tinta** e a caixa (alta/baixa) do original e reusa as duas;
- quebra o texto e escolhe o **maior corpo que ainda cabe**, por busca binária,
  centralizado no mesmo espaço.

Tudo isso é desenhado num canvas em coordenadas da imagem, então acompanha o
zoom e o arrasto sem recalcular nada. A fonte do letreiro é selecionável
(letreiro / sem serifa / serifada) — as fontes clássicas de scanlation (Wild
Words, CC) são proprietárias e não podem ser embutidas.

### Motores de tradução

| Motor | Precisa de IA | Comportamento |
|---|---|---|
| **Automático** | não | tenta Google, depois MyMemory, e só recorre à IA se os dois falharem |
| **IA (contexto)** | sim | corrige o ruído do OCR antes de traduzir, entende gíria e onomatopeia |
| **IA com visão** | sim | o modelo **lê os balões direto da imagem**, sem Tesseract — a página vai numerada, no formato do paper de tradução multimodal. Exige `*_VISION_MODEL` configurado |
| **Google** | não | endpoint público do tradutor, sem chave; rápido e literal |
| **MyMemory** | não | reserva quando o Google recusa; cota diária no plano anônimo |

Os motores sem IA não sabem consertar OCR, então o servidor descarta antes o que
tem menos de duas letras de verdade — sem isso um balão de ruído viraria uma
requisição desperdiçada e uma legenda sem sentido na página. O teto de requisições
simultâneas é **do processo**, não da requisição: com três páginas em paralelo, um
teto por chamada viraria uma rajada e o Google responderia `429`.

Três guardas valem para todos os motores, porque o erro nasce no OCR: o `|` que
o Tesseract devolve no lugar do "I" de letra de HQ volta a ser pronome
(`THEN | WILL GO` → `THEN I WILL GO`); letras soltas de onomatopeia desenhada
(`W H Oo OSM`) são descartadas como ruído; e, nos motores web, texto que volta
**igual** (nome próprio, onomatopeia) não é reletrado — a arte original fica na página.

Há ainda **`explicar`** — chat em streaming sobre a cena, com a sinopse e o texto
já reconhecido como contexto, instruído a não dar spoiler além do ponto atual.

### Traduzindo o capítulo inteiro

Com **traduzir** ligado, o capítulo inteiro entra numa fila com **barra de
progresso** (`23/59 páginas`). O pipeline tem dois estágios, porque o gargalo de
cada um é diferente: o OCR é serial (o pool do Tesseract não serve duas páginas ao
mesmo tempo) e alimenta a tradução, que roda **três páginas em paralelo** na rede.
Terminado o capítulo, a fila **segue pelos próximos**, na ordem, cedendo a vez
sempre que você pede o OCR da página que está lendo.

O resultado fica em cache por `capítulo:página`, então virar a página ou avançar de
capítulo já encontra a tradução pronta. Ligue **traduzir sozinho ao abrir** nas
opções para o capítulo começar traduzido. Desligar o botão para a fila na hora.

Com o capítulo traduzido, **⬇ Traduzido** no leitor baixa um CBZ com os balões já
letreirados (`<capítulo> (traduzido).cbz`, ao lado do original na biblioteca local).
Dá para reler offline, em qualquer leitor de CBZ, sem rodar o OCR e o LLM de novo.
Página ainda sem tradução entra como o scan original.

O idioma do OCR é o do **scan**, não o da obra: Naruto é japonês, mas o capítulo
publicado em inglês é reconhecido com `eng`. Modelos (`.traineddata`) são baixados
uma vez e ficam no cache do app.

### Memória da obra e página para o modelo de visão

No modo **IA**, as opções do leitor mostram a seção **Contexto da obra**:

- quantos nomes e páginas a memória já tem, e **limpar memória da obra** — um nome
  ou gênero gravado errado se repetiria no resto da obra, então dá para zerar;
- **editar glossário** — cada termo pode ser corrigido, removido ou criado à mão.
  Termo que você toca fica **fixado** (🔒): a IA não muda mais a forma nem o
  gênero, e ele vai primeiro no prompt. É a saída para o erro de OCR que a
  memória congelava ("OCEMON FOX") sem ter de apagar tudo. Nome aprendido só de
  balões que o OCR leu com **confiança abaixo de 60** entra como **a confirmar**:
  fica fora do prompt, com a grafia editável e o botão **confirmar**, até você
  fixá-lo (ou o OCR ler a mesma grafia de novo com confiança);
- **IA vê a página** (desligado por padrão): manda junto a página reduzida com o
  `id` desenhado em cada balão ao **modelo de visão** do provedor. Acerta melhor quem
  fala e o gênero (no paper de referência, xCOMET 0,758 → 0,776 em JA→EN), mas
  custa mais tokens por página. Sem modelo de visão configurado, fica desabilitado.

A memória é por obra **e** idioma de chegada, local (`.cache/series-memory`), com
teto de 80 nomes e 60 notas; o prompt usa só as 5 notas mais recentes antes da
página atual — contexto longo piora a tradução. Só entra no glossário termo que
aparece no texto da página (o modelo pequeno inventava personagens).

A seção **Estilo da tradução** traz as três decisões em que tradutor e leitor
mais discordam, e que viram regra do prompt:

| Opção | Valores |
|---|---|
| **Tom** | natural (scanlation fluida) · literal (colada no original) · localizada (adapta piada, gíria e referência cultural) |
| **Honoríficos** | manter (`-san`, `senpai`, `oppa`) · adaptar ao tratamento do idioma de chegada |
| **Onomatopeias** | traduzir · manter a arte original (o balão volta vazio e nada é repintado) |

Texto **fora de balão** (legenda, placa, onomatopeia — o detector sabe qual é)
vai marcado ao modelo, para não ser traduzido como fala de personagem.

**Corrigir um balão à mão** — clique no balão (toque, no celular) para fixar o
original e use **✎ editar tradução**. A correção fica guardada no aparelho, por
obra, capítulo, página e idioma, e **vence a tradução automática** sempre que a
página for traduzida de novo; texto vazio deixa a arte original naquele balão.
**desfazer correção** volta ao automático.

Cada tradução volta com o eco do começo do original (`src`): quando o modelo pula
uma fala curta e escorrega as seguintes, o servidor devolve cada fala ao balão
que o eco identifica — balão vazio (refeito com **R**) em vez de fala no balão
errado. Resposta cortada no limite de tokens aproveita os pares que fecharam.

---

## 🖼️ Visualizador (estilo Picasa)

- **scroll** = zoom ancorado no cursor (o ponto sob o mouse não sai do lugar)
- **arrastar** = pan, com inércia ao soltar; **pinça** com dois dedos
- **duplo clique** alterna ajuste ↔ 1:1 no ponto clicado
- **navegador em miniatura** aparece no canto ao ampliar; arrastável
- modos **página / dupla / tira (webtoon)**, ajuste largura/altura/página, RTL
- filmstrip de páginas, slider de zoom, atalhos: `← →` `espaço` `+ -` `0` `1`
  `o` (OCR) `t` (original/tradução) `l` (lente) `f` (tela cheia) `Esc`
- **lente** (opcional, botão 🔎 ou `l`): a página fica como foi desenhada; segure o
  ponteiro parado por 200 ms e uma lupa mostra a tradução por baixo (roda muda
  o aumento 1.5×/2×/3×). Aro tracejado = página ainda sem tradução
- tradução por IA de uma página inteira fica em cache em disco por 7 dias; trocar
  modelo, prompt, estilo ou termo fixado no glossário invalida sozinho

O sentido de leitura segue a obra: HQ ocidental e PDF abrem da esquerda para a
direita; mangá, da direita para a esquerda.

### Leitor de livro

Livro não tem página nem balão, então o OCR não entra. O capítulo chega como
parágrafos numerados e abre num leitor próprio — coluna de leitura com medida fixa.

| Controle | O que faz |
|---|---|
| **sumário** | o capítulo atual na barra é um seletor: troca de capítulo num clique (`[` e `]` no teclado) |
| **◫ bilíngue** (`B`) | original à esquerda, tradução à direita, parágrafo alinhado com parágrafo; no celular, um em cima do outro |
| **📖 glossário** (`G`) | o mesmo [glossário editável](#memória-da-obra-e-página-para-o-modelo-de-visão) do leitor de páginas |
| **⚙ tradução** | motor (Tradutor Web ou IA), idioma de chegada, tom e honoríficos |
| **papel** / **Aa** / `A−` `A+` | escuro, sépia ou claro · serifada ou sem serifa · corpo da letra |
| **🔊 ouvir** (`L`) / **⚙ voz** | lê em voz alta a partir do parágrafo visível e segue para o próximo capítulo; motor, voz e velocidade |

A tradução usa o **mesmo endpoint** do mangá, em modo **prosa**: prompt de
tradutor literário (parágrafo inteiro, voz do narrador, travessão de diálogo em
português) no lugar do de scanlation, que mandava encurtar para caber no balão.
Os lotes são cortados por quantidade **e** por tamanho (10 parágrafos ou ~3.600
letras), três em paralelo, e cada lote leva o fim do trecho anterior como
contexto. O teto de balão (400 letras) não vale aqui — ele cortava a tradução de
todo parágrafo comprido; nos motores web o parágrafo longo vai em pedaços, sempre
em fim de frase. **Clicar num parágrafo volta ao original** — o equivalente ao `t`
do leitor de páginas. O que já foi traduzido na sessão fica guardado: voltar a um
capítulo não paga a tradução de novo.

**Leitura em voz alta (TTS PT-BR).** Lê a tradução quando já existe; senão, o
original. O parágrafo falado fica destacado e clicar em outro leva a leitura até
ele. Motores, locais primeiro:

| Motor | Tipo | Como ligar |
|---|---|---|
| **Kokoro** (padrão) | local | `docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu:latest` · vozes `pf_dora`, `pm_alex` |
| **Piper** | local | `pip install "piper-tts[http]"`, `python -m piper.download_voices pt_BR-faber-medium`, `python -m piper.http_server -m pt_BR-faber-medium` |
| **Voz do sistema** | local | nada: usa as vozes instaladas (Web Speech API) |
| **OpenAI TTS**, **ElevenLabs**, **Azure Speech**, **Google Cloud TTS** | nuvem | chave no painel **⚙ voz** (ou no `.env`) |

A chave fica em `.cache/tts-config.json` e nunca volta para o navegador. Se o
motor escolhido estiver fora do ar, a leitura continua na voz do sistema.

No EPUB a ordem de leitura vem do *spine* do OPF, e item marcado `linear="no"`
(notas da editora, propaganda) fica fora do fio principal.

---

## 🔖 Onde você parou

- **Continuar lendo** — a página e o capítulo de cada obra são gravados a cada
  virada de página; a fila aparece no topo do catálogo.
- **Marcadores** — o botão 🔖 no leitor fixa a página exata; a linha "Marcadores"
  no catálogo volta direto para ela.
- **Capítulos lidos** — chegar na última página marca o capítulo. Na lista, cada
  linha tem `○/✓` para alternar à mão e `⤓` para marcar aquele e **todos os
  anteriores** (útil ao pegar uma série no meio). O painel mostra `X de Y lidos`
  e o card do catálogo traz o contador.
- **Capítulos novos** — os favoritos são conferidos na abertura, a cada 6 h e ao
  voltar para a janela (cada obra no máximo a cada 6 h). Capítulo novo vira o selo
  `+N` no card e um aviso na tela; com **Avisar capítulos novos** ligado em
  Configurações › Geral, também um aviso do sistema quando o app está em segundo
  plano — o clique abre a obra.

Tudo fica na máquina: no `localStorage` do app e numa cópia em disco do servidor
(`<CACHE_DIR>/state.json`, gravada a cada mudança). Se o `localStorage` encher ou for
limpo, a cópia em disco devolve favoritos, progresso, lidos, marcadores e preferências
no próximo boot. Nada sai da máquina. O botão **⭳ Backup** na
barra de cima baixa um `.json` com favoritos, progresso, marcadores e capítulos
lidos; **⭱ Importar** restaura esse arquivo (em qualquer máquina) sem precisar de
conta nem serviço externo.

---

## 🤖 Configuração de IA

A IA é integrada via **Vercel AI SDK**, permitindo escolher o provider através da
variável `AI_PROVIDER`:

| Provider | `AI_PROVIDER` | Descrição |
|---|---|---|
| **Ollama** (padrão) | `ollama` | Execução local com modelos como `qwen2.5:7b-instruct`. Modelos com raciocínio (`qwen3.x`, `deepseek-r1`) rodam com `reasoning_effort: none` — senão gastam o limite de tokens pensando e devolvem resposta vazia. A tradução usa a saída JSON com gramática do Ollama (`response_format: json_object`) |
| **OpenRouter** | `openrouter` | Gateway em nuvem para dezenas de modelos (Llama 3.3, Claude, GPT, etc.) |
| **OpenAI-Compatible** | `openaicompatible` | Qualquer endpoint compatível (LM Studio, vLLM, LiteLLM, Groq, etc.) |

```env
# Escolha do provider: ollama | openrouter | openaicompatible
AI_PROVIDER=openrouter

# Configurações do OpenRouter
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_MODEL=meta-llama/llama-3.3-70b-instruct
OPENROUTER_VISION_MODEL=

# Ou configurações do Ollama
OLLAMA_BASE_URL=http://127.0.0.1:11434/v1
OLLAMA_MODEL=qwen2.5:7b-instruct

# Ou OpenAI-Compatible (LM Studio / vLLM / etc.)
OPENAI_COMPATIBLE_BASE_URL=http://127.0.0.1:1234/v1
OPENAI_COMPATIBLE_API_KEY=lm-studio
OPENAI_COMPATIBLE_MODEL=model-id

# Variáveis globais retrocompatíveis
AI_MAX_TOKENS=1200          # modelos de raciocínio voltam vazios com valor baixo
AI_TIMEOUT_MS=120000
```

O selo no canto inferior mostra o provider e modelo ativo ou o erro de conexão.
Estar listado em `/v1/models` não prova que o modelo responde — o teste real é
pedir uma tradução.

> [!NOTE]
> O `.env` **não é versionado** e a varredura de segredos reprova o build se uma
> chave escapar para um arquivo que está. Veja [Verificação](#-verificação).

## 🧩 Configuração

Além das variáveis de IA acima, o `.env.example` lista as demais. Valores são lidos
de `src/server/config.ts` e dos providers.

| Variável | Para quê | Obrigatória / padrão | Exemplo |
|---|---|---|---|
| `PORT` | porta HTTP do servidor | padrão `7788` | `PORT=7788` |
| `LOCAL_LIBRARY` | pastas da biblioteca local, separadas por `;` | padrão vazio (desativada) | `LOCAL_LIBRARY=D:\Mangas;E:\HQ` |
| `CACHE_DIR` | cache de páginas, memória da obra e modelos | padrão `.cache` | `CACHE_DIR=.cache` |
| `IMAGE_CACHE_MB` | teto do cache de imagens das fontes online em disco (`<CACHE_DIR>/img`); a menos usada sai primeiro | padrão `512`, `0` desliga | `IMAGE_CACHE_MB=1024` |
| `SYNC_DIR` | pasta sincronizada entre máquinas (também em Configurações › Dados) | padrão vazio (desligada) | `SYNC_DIR=D:\OneDrive\MangaLens` |
| `TRANSLATE_CONCURRENCY` | traduções simultâneas nos motores web | padrão `5` | `TRANSLATE_CONCURRENCY=3` |
| `HTTP_BACKOFF_MS` | espera base entre tentativas HTTP, em ms | padrão `400` | `HTTP_BACKOFF_MS=800` |
| `UPDATE_CHECK` | `off` desliga a consulta de versão nova | padrão ligado | `UPDATE_CHECK=off` |
| `MANGA_LENS_SECRET` | segredo que assina as URLs do proxy de imagem | padrão gerado e guardado no `CACHE_DIR` | — |
| `MADARA_SITES` | sites Madara extras, no formato `nome\|título\|url\|idioma` | padrão vazio | `MADARA_SITES=meusite\|Meu Site\|https://exemplo.org\|pt-br` |
| `ARCHIVE_SERIES` | séries extras do Internet Archive, separadas por `;` | padrão vazio | `ARCHIVE_SERIES=Serie Um;Serie Dois` |
| `OPDS_CATALOGS` | [catálogos OPDS](#catálogo-opds-komga-kavita-calibre), no formato `id\|nome\|url\|usuario:senha\|tipo\|idioma` | padrão vazio | `OPDS_CATALOGS=komga\|Komga\|http://nas:25600/opds/v1.2/catalog\|eu:senha\|hq` |
| `AI_PROVIDER` | provedor de IA: `ollama`, `openrouter` ou `openaicompatible` | padrão `ollama` | `AI_PROVIDER=openrouter` |
| `AI_MAX_TOKENS` | teto de tokens da resposta do LLM | padrão `1200` | `AI_MAX_TOKENS=1200` |
| `AI_TIMEOUT_MS` | tempo máximo de uma chamada ao LLM | padrão `120000` | `AI_TIMEOUT_MS=120000` |

As chaves (`*_API_KEY`) ficam só no `.env` local, nunca no repositório.

---

## ✅ Verificação

Duas camadas, de propósito. `bun run check` é determinístico e roda offline — cobre
lint, tipos, varredura de segredos e testes unitários, e é o portão local antes de
qualquer commit. No CI, o job `check` roda esses mesmos passos e ainda compila o
cliente (`bun run build:client`), enquanto o job `e2e` roda os testes de interface
em paralelo. Os `smoke` batem em provider de verdade: provam a integração, mas
dependem de site de terceiro no ar, então nunca entram no CI.

Os guardrails de segurança e qualidade dos workflows vêm dos reusable workflows
`juninmd/base-actions@main`: `validate.yml` (validação do PR), `security.yml`
(segredos no histórico git), `sast.yml` (TruffleHog, Trivy, Semgrep e zizmor) e
`comments-scan.yml` (segredos em issues, PRs, reviews e comentários). Os workflows
locais complementam com `ci.yml`, `commits.yml`, `desktop.yml` e `release.yml`;
actions de terceiros ficam fixadas por SHA de commit.

```powershell
bun run check           # lint + typecheck + segredos + testes (sem rede, ~10s)

bun run lint            # biome: correctness, suspicious, complexity, performance,
                        # security — aviso conta como erro
bun run lint:fix        # aplica as correções seguras
bun run typecheck       # tsc --noEmit sobre src, scripts e tests
bun run secrets         # credenciais e dados pessoais nos arquivos versionados
bun run secrets:history # o mesmo, em todo blob de todo commit (auditoria)
bun run test            # bun test: assinatura HMAC, allowlist de host, travessia
                        # de caminho, CBZ/CBR, EPUB/TXT/FB2/PDF de texto, acervo de
                        # livros, glossário, prompts, retry/backoff, tradutores,
                        # agregação, versão da release
```

Os **testes de interface** (`tests-e2e/`) abrem o app no Chromium e percorrem
catálogo, painel da obra, leitor (virar página, progresso salvo), atalhos, paleta
e configurações. A biblioteca local é montada pelo próprio teste e a API que iria a
sites de terceiro é respondida ali, então também rodam sem rede, num job separado do CI.

```powershell
bun run e2e             # build do cliente + testes de interface (~10s)
# navegador fora do cache do Playwright: CHROMIUM_PATH=/caminho/do/chrome bun run e2e
```

O **linter é o Biome**. `style` e `a11y` ficam de fora para a regra do linter não
virar refactor de arquivo inteiro; as cinco categorias que apontam *defeito* estão
ligadas, e cada exceção tem o motivo escrito ao lado dela em `biome.jsonc`.

A **varredura de segredos** procura chave de OpenAI/OpenRouter, token de GitHub,
credencial AWS/Google/Slack, chave privada, JWT, credencial embutida em URL,
segredo escrito no código e caminho pessoal. Placeholder de documentação
(`sk-or-v1-...`) não reprova; a permissão é por igualdade exata, nunca por
"contém", para não virar porta dos fundos. O achado mostra arquivo, linha e regra —
**nunca o segredo inteiro**, para não trocar um vazamento por outro no log do CI.

```powershell
bun run smoke           # API: providers, filtros, ciclo busca→série→páginas→imagem,
                        # ciclo busca→livro→parágrafos, recusa de URL não assinada,
                        # tessdata, health da IA
bun run smoke:browser   # UI real no chromium: zoom no scroll, arrasto, duplo clique,
                        # navegador em miniatura, OCR de verdade, modo tira, EPUB
bun run smoke:canvas    # letreiramento pixel a pixel: tinta dentro do balão e ocupando o espaço
bun run smoke:desktop   # app Tauri compilado, inspecionado por CDP: porta do sidecar,
                        # CORS, canvas não-tainted, assets do OCR, sidecar sem órfão
bun run bench:page      # latência de /api/local/page em CBZ (sequencial e concorrente)

# diagnóstico quando algo dá errado
node scripts/ocr-probe.mjs 10     # qualidade crua do OCR numa página real
bun run scripts/ai-probe.ts       # resposta CRUA do LLM no prompt de tradução
node scripts/make-test-cbz.mjs    # cria .testlib com CBZ + pasta para o provider local
```

### Release automática

Todo commit que entra na `main` vira **tag e release**, pelo workflow
`.github/workflows/release.yml`. A versão sai do prefixo dos commits
(Conventional Commits):

| Prefixo | Sobe |
|---|---|
| `feat:` | minor (`0.4.0` → `0.5.0`) |
| `fix:`, ou qualquer outro assunto | patch (`0.4.0` → `0.4.1`) |
| `tipo!:` ou `BREAKING CHANGE:` no corpo | major (`0.4.0` → `1.0.0`) |

O commit de merge do GitHub não conta — quem descreve a mudança são os commits
dentro dele. As notas saem agrupadas por prefixo (Novidades / Correções /
Desempenho / Por dentro). O cálculo mora em `scripts/release-notes.ts` e **tem
teste**, porque versão publicada não se despublica; para ver o que sairia sem
publicar nada:

```powershell
bun run scripts/release-notes.ts
```

#### Versão e atualização no app

O ciclo inteiro, do commit ao app atualizado:

```
commit semântico na principal ──► release.yml calcula a versão, cria a tag e a release
                                  └─► job desktop compila o instalador e o anexa à release
app aberto ──► consulta a última release ──► há versão nova?
                                  └─► tela cheia: contagem → download → SHA-256 → instalador → reabre
app reaberto ──► "MangaLens atualizado: v0.8.0 → v0.9.0" com as notas da release
```

- **Versão sempre visível**: no pé do trilho lateral, no cabeçalho das
  **Configurações** e na seção **Sobre**. Rodando do código-fonte (`bun run dev`) ela é
  `dev` e a checagem não roda; só o build da release tem versão.
- **Atualização automática** (só no app instalado): ao achar versão nova, o app abre uma
  tela cheia com **contagem de 5 s** (botões *Atualizar agora* e *Agora não*) e depois
  mostra cada etapa — `Baixando a v0.9.0… 11,4 de 36,2 MB (31%)`, `Conferindo a
  integridade (SHA-256)…`, `Abrindo o instalador…` — antes de abrir o instalador do
  Windows com a barra de progresso dele e **reabrir sozinho na versão nova**. *Agora
  não* adia por um dia; instalador que falha também não vira laço de "atualizando…" a
  cada abertura.
- **Depois de atualizar**, a primeira abertura mostra *de qual versão para qual* e as
  notas da release.
- **Nas Configurações → Atualização**: verificar agora, **Atualizar agora**, e dois
  interruptores — *verificar automaticamente* (ao abrir e a cada 6 h; desligado, o
  servidor nem consulta o GitHub) e *instalar sozinho*. No navegador, e quando a
  release não publica o hash do instalador, o botão vira **Baixar vX.Y.Z** (manual).
- `UPDATE_CHECK=off` desliga a consulta por completo. `GET /api/version` devolve o dado.

<table>
<tr>
<td width="50%"><img src="docs/evidence/update-downloading.png" alt="Tela cheia Atualizando o MangaLens, de v0.8.0 para v0.9.0, com barra de progresso e 20,2 de 36,2 MB baixados" /><br/><b>Atualizando</b> &ndash; cada etapa na tela, com as notas da release.</td>
<td width="50%"><img src="docs/evidence/settings-atualizacao.png" alt="Configurações, seção Atualização, com versão instalada e disponível e os interruptores de verificação e instalação automáticas" /><br/><b>Configurações → Atualização</b> &ndash; versão, verificar agora e os interruptores.</td>
</tr>
</table>

**Como o instalador é conferido.** O sidecar só baixa a URL que ele mesmo montou a
partir da release deste repositório (`github.com/juninmd/manga-lens/releases/download/vX.Y.Z/…exe`),
segue redirects um salto por vez e só aceita `github.com` e `*.githubusercontent.com`.
O arquivo só é aceito se o tamanho e o **SHA-256 publicado pelo GitHub** para ele
baterem e se começar com a assinatura de executável do Windows. Quem abre o instalador
é o shell Rust (`install_update`), que só roda um `MangaLens_X.Y.Z_x64-setup.exe`
dentro da pasta de atualizações do app — o front não escolhe o programa.

> **Isto não é a assinatura do atualizador oficial do Tauri.** O hash vem da mesma
> API que a URL: protege de download corrompido ou de CDN trocando o arquivo, não de
> uma conta do GitHub comprometida. Para isso é preciso o par de chaves do Tauri
> (`bunx tauri signer generate`, chave pública em `tauri.conf.json`, privada no secret
> `TAURI_SIGNING_PRIVATE_KEY`) — só o dono do repositório pode criá-lo.

- O job `desktop` do `release.yml` carimba a versão da tag (`scripts/set-version.ts` →
  `src/server/build-info.json` e os manifestos do Tauri; nunca commitado), compila o
  instalador NSIS, o anexa à release e escreve nome, tamanho e SHA-256 no resumo do job.
- `commits.yml` confere, no PR, se commits e título seguem Conventional Commits
  (`bun run commits` roda o mesmo teste localmente).
- `desktop.yml` roda `cargo check` (alvo Windows) e os testes do módulo de instalação
  quando um PR mexe em `src-tauri/`: o instalador só é compilado **depois** do merge, e
  um erro de Rust só apareceria com a release já publicada sem instalador.

### Armadilhas já pagas

- **Detectar o Tauri pelo protocolo não funciona**: na v2 o Windows serve o app em
  `http://tauri.localhost`. Testar `location.protocol` fazia o front chamar
  `/api/search` no próprio bundle e receber o `index.html` — o sintoma é
  `Unexpected token '<', "<!DOCTYPE "... is not valid JSON`. A detecção correta é
  pela presença de `__TAURI_INTERNALS__`.
- **Canvas tainted mata o OCR**: com o front em `tauri.localhost` e a API em
  `127.0.0.1`, sem `Access-Control-Allow-Origin` + `img.crossOrigin` o
  `getImageData` lança e o OCR nunca roda.
- **CSP própria quebra o `invoke`**: o bridge do Tauri chama
  `http://ipc.localhost/<comando>`, então `connect-src` precisa listar
  `ipc: http://ipc.localhost`.
- **Pré-carregar imagem sem `crossOrigin`** deixa no cache uma resposta sem
  cabeçalho CORS, e o `<img>` do leitor herda ela — canvas tainted mesmo com o
  atributo correto no elemento visível.
- **A allowlist do proxy vale a cada salto do redirect**, de propósito — senão um
  CDN da lista que responda 302 levaria o proxy a um host interno. Provider novo
  precisa registrar o host do **CDN**, não só o do site: o Archive serve a página
  por `ia802800.us.archive.org`, e sem o sufixo toda HQ morria em `403`.
- **`lto = true` estoura o rustc** nesta máquina (`LLVM ERROR: out of memory`).
- **Modelo que raciocina volta `content` vazio** se o `max_tokens` for apertado —
  o lote de tradução dimensiona o orçamento pelo tamanho do lote, e o servidor
  loga `finish_reason` quando vem vazio.
- **Sidecar órfão**: se a janela morre a seco, o evento de saída do Tauri não
  roda; por isso o servidor recebe `PARENT_PID` e se encerra sozinho.

---

## 🤝 Contribuindo

- Commits em [Conventional Commits](https://www.conventionalcommits.org): o `release.yml` lê o prefixo (`feat:`, `fix:`, `tipo!:`) para decidir a versão.
- Antes de abrir PR, rode `bun run check` (lint, tipos, varredura de segredos e testes).
- Regras de agentes e do repositório estão em `AGENTS.md`.

## 📚 Documentação

| Documento | O que tem |
|---|---|
| 🌐 [Fontes](docs/sources.md) | os providers, os filtros que cada um aplica no servidor e o resultado da validação de imagens |
| 🔬 [Pesquisa de OCR e tradução](.workflow/6-ocr-translation-research/research.md) | modelos avaliados para o OCR de balões e as recomendações priorizadas |

## 🔐 Segurança

| Camada | Proteção |
|---|---|
| Imagens | `/api/img` só entrega URL **assinada em HMAC** com host em allowlist, conferida a cada redirect |
| Arquivos locais | caminho fora de `LOCAL_LIBRARY` é recusado, barreira contra travessia de caminho |
| Segredos | `.env` não é versionado; `bun run secrets` reprova credencial escrita no repositório; os workflows `security.yml` (histórico git) e `comments-scan.yml` (issues/PRs/comentários) rodam Gitleaks + TruffleHog via `juninmd/base-actions@main` |
| Dados | OCR roda na máquina; progresso e backup ficam no `localStorage` e num `.json` local |

---

## 🚧 Limites conhecidos

- O OCR padrão continua sendo o Tesseract: texto estilizado, japonês horizontal e
  onomatopeia desenhada ainda saem com erro. O motor **Mangá** (manga-ocr em ONNX)
  existe como opção para japonês, mas só vale depois de fixado (`bun run pin:manga-ocr`)
  e medido contra o Tesseract; `hayai-ocr-v2` não foi integrado — ver
  `.workflow/6-ocr-translation-research/research.md`.
- Sem o detector neural (offline no primeiro uso, ou desligado), página colorida e
  texto fora de balão voltam a depender da passada de página inteira, que rende menos.
- Com modelo local de 7B (`qwen2.5:7b-instruct`), o capítulo 1 de Naruto sai
  inteiro (59 páginas, ~9 s/página numa RTX 4060 Ti), mas com erros de tradução
  visíveis e erro de OCR que o glossário pode congelar ("OCEMON FOX"). Use
  **limpar memória da obra** se isso acontecer, ou um modelo maior.
- MangaPill e Weeb Central são HTML: mudança de layout no site quebra o parser
  (o provider cai sozinho, sem derrubar a busca).
- Capítulo do MangaDex com `pages: 0` é link externo e fica fora da lista.
- PDF de **texto** sem sumário abre em blocos de 10 páginas. PDF **misto** — texto
  com páginas escaneadas no meio — é tratado pelo que predomina na amostra.
- Série OPDS com volumes em EPUB abre cada volume inteiro como um capítulo (o EPUB
  avulso, buscado direto, abre capítulo a capítulo). OPDS 2.0 (JSON) é lido, mas sem
  autenticação OAuth e sem o perfil de streaming de páginas (OPDS-PSE só no Atom).
- O acervo do Gutenberg é majoritariamente em inglês (~483 títulos em português);
  título sem EPUB no espelho (~21 mil, só TXT ou áudio) fica fora da busca.
- Glossário, tom e honoríficos só valem nos motores de IA: Google e MyMemory
  traduzem frase a frase, sem contexto.
- `.cb7` (7-Zip) não é lido: as bibliotecas WASM disponíveis têm licença indefinida
  ou são feitas só para browser.

## 📄 Licença

Sem licença definida: ainda não há arquivo `LICENSE`. Até o autor escolher uma, nenhum direito de uso ou redistribuição está concedido.
