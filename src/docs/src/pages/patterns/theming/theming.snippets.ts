import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `theme-store.ts`, shown by the page patterns/theming.
 */
export const THEME_STORE: SourceFile = {
  name: 'theme-store.ts',
  lang: 'ts',
  code: `// theme.ts — a module shared by the whole application
import { signal } from '@xaendar/reactivity';

/**
 * The themes of the application, in the words of the \`color-scheme\` of CSS: \`light dark\` follows the system.
 */
export type Theme = 'light dark' | 'light' | 'dark';

/**
 * The meta of index.html choosing the colors of the page, which holds the stored theme already. The server has none.
 */
const meta = typeof document === 'undefined'
  ? null
  : document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');

/**
 * The current theme.
 */
export const theme = signal((meta?.content ?? 'light dark') as Theme);

/**
 * Applies a theme to the page and remembers it.
 *
 * @param value - The theme.
 */
export function setTheme(value: Theme): void {
  theme.set(value);
  meta!.content = value;
  try {
    localStorage.setItem('theme', value);
  } catch {
    // Storage may be unavailable: the theme still applies, it is just not remembered
  }
}`
};

/**
 * The snippet `entry-server.ts`, shown by the page patterns/theming.
 */
export const THEME_SERVER: SourceFile = {
  name: 'entry-server.ts',
  lang: 'ts',
  code: `export async function render(url: string, request?: Request): Promise<RenderedPage> {
  const page = await renderPage(AppRootComponent, undefined, { url, request });
  const theme = /(?:^|;\\s*)theme=(light|dark)(?:;|$)/.exec(request?.headers.get('cookie') ?? '')?.[1];
  // It takes the place of the meta of index.html
  return theme ? { ...page, meta: [...page.meta ?? [], { name: 'color-scheme', content: theme }] } : page;
}`
};
