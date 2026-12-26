export const BASE_TITLE = 'MangaLens — leitor com OCR e tradução pt-BR';

export const seriesHash = (provider: string, id: string): string =>
  `#/s/${encodeURIComponent(provider)}/${encodeURIComponent(id)}`;

export const readerHash = (provider: string, id: string, chapterId: string): string =>
  `#/r/${encodeURIComponent(provider)}/${encodeURIComponent(id)}/${encodeURIComponent(chapterId)}`;

export const setDocumentTitle = (title?: string): void => {
  document.title = title ? `${title} — MangaLens` : BASE_TITLE;
  const live = document.getElementById('route-live');
  if (live) live.textContent = title ?? 'Catálogo';
};
