/** Sem acento e em minusculas: "Coração" e "coracao" sao a mesma busca. */
export const plain = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
