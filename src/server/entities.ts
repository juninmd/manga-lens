/** Maior code point Unicode: acima disso `String.fromCodePoint` lanca RangeError. */
const MAX_CODE_POINT = 0x10ffff;

const ENTITIES = new Map<string, string>([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  // espaco comum: o inseparavel atrapalhava a comparacao de titulos
  ['nbsp', ' '],
]);

/** Nomes do HTML 4 em faixas seguidas do Unicode; `-` pula um code point sem nome. */
const RANGES: [number, string][] = [
  [0xa1, 'iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml'],
  [0x391, 'Alpha Beta Gamma Delta Epsilon Zeta Eta Theta Iota Kappa Lambda Mu Nu Xi Omicron Pi Rho - Sigma Tau Upsilon Phi Chi Psi Omega'],
  [0x3b1, 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigmaf sigma tau upsilon phi chi psi omega'],
  [0x2018, 'lsquo rsquo sbquo - ldquo rdquo bdquo - dagger Dagger bull - - - hellip'],
  [0x2190, 'larr uarr rarr darr harr'],
];
for (const [start, names] of RANGES) {
  for (const [i, name] of names.split(' ').entries()) if (name !== '-') ENTITIES.set(name, String.fromCodePoint(start + i));
}

const SINGLES =
  'OElig=Œ oelig=œ Scaron=Š scaron=š Yuml=Ÿ fnof=ƒ circ=ˆ tilde=˜ ndash=– mdash=— permil=‰ prime=′ Prime=″ lsaquo=‹ rsaquo=› oline=‾ frasl=⁄ euro=€ trade=™ infin=∞ minus=− ne=≠ le=≤ ge=≥ asymp=≈ loz=◊ spades=♠ clubs=♣ hearts=♥ diams=♦';
for (const pair of SINGLES.split(' ')) ENTITIES.set(pair.slice(0, -2), pair.slice(-1));

const windows1252 = new TextDecoder('windows-1252');

function fromCode(match: string, code: number): string {
  if (!Number.isInteger(code) || code > MAX_CODE_POINT) return match;
  // 128 a 159 sao controles no Unicode; o HTML manda ler como Windows-1252 (`&#146;` e' ’)
  if (code >= 0x80 && code <= 0x9f) return windows1252.decode(new Uint8Array([code]));
  return String.fromCodePoint(code);
}

/**
 * Decodifica entidades de paginas, catalogos e livros. Nome desconhecido ou
 * referencia impossivel fica como texto: um `&#99999999;` num resumo nao pode
 * derrubar a leitura do arquivo inteiro. Passada unica, para `&amp;lt;` virar
 * `&lt;` e nao `<`. O `;` e' obrigatorio: sem ele `?a=1&copy=2` viraria `?a=1©2`.
 */
export const decodeEntities = (s: string): string =>
  s.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z][a-z0-9]*));/gi, (match, hex?: string, dec?: string, name?: string) => {
    if (name) return ENTITIES.get(name) ?? match;
    return fromCode(match, hex ? Number.parseInt(hex, 16) : Number(dec));
  });
