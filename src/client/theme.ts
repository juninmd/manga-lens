/**
 * Tema: "sistema" (segue o claro/escuro do SO) ou fixo. A escolha fixa fica em
 * `localStorage`; "sistema" e' a ausencia dela.
 *
 * As cores vem dos tokens do Sonido, que so' trocam por `data-theme` no <html>
 * (sem `prefers-color-scheme` no CSS). Por isso o atributo fica sempre preenchido
 * com o tema que vale agora, e no modo "sistema" acompanha a troca do SO.
 */
export type ThemeMode = 'system' | 'light' | 'dark';

const KEY = 'ml:theme';

const systemTheme = (): 'light' | 'dark' =>
  typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';

export function getThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

let watching = false;

/** No modo "sistema", troca junto com o SO sem recarregar. */
function watchSystem(): void {
  if (watching || typeof matchMedia !== 'function') return;
  watching = true;
  matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => {
    if (getThemeMode() !== 'system') return;
    const theme = systemTheme();
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#151412' : '#f7f3ea');
  });
}

export function applyTheme(mode: ThemeMode): void {
  const theme = mode === 'system' ? systemTheme() : mode;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#151412' : '#f7f3ea');
  watchSystem();
  try {
    if (mode === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, mode);
  } catch {
    // modo privado: o tema vale so' nesta sessao
  }
}

/** Tema que esta' valendo agora (o do sistema, se nada foi escolhido). */
export const effectiveTheme = (): 'light' | 'dark' => {
  const set = document.documentElement.dataset['theme'];
  if (set === 'light' || set === 'dark') return set;
  return systemTheme();
};

export const toggleTheme = (): void => applyTheme(effectiveTheme() === 'dark' ? 'light' : 'dark');
