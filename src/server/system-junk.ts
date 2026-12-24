/**
 * Arquivos que o sistema cria e que tem nome de pagina ou de volume sem ser:
 * - `__MACOSX/` e `._nome`: atributos do macOS, gravados ao compactar uma pasta no
 *   Finder ou ao copiar para pendrive/rede. `._001.jpg` tem 4 KB e nao e' imagem;
 * - `@eaDir/`: miniaturas do Synology.
 * Nome que so' comeca com ponto passa: ".hack" e' titulo de manga.
 */
const JUNK_RE = /(^|[\\/])(?:__MACOSX|@eaDir|\._[^\\/]*)(?:[\\/]|$)/;

/** Vale para o nome de um arquivo ou pasta e para o caminho dentro de um CBZ/CBR. */
export const isSystemJunk = (name: string): boolean => JUNK_RE.test(name);
