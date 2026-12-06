import { signal } from '@xaendar/core/signals';
import { ProvideIn } from '@xaendar/di';

/**
 * Color themes of the documentation.
 */
export type Theme = 'light' | 'dark';

/**
 * The color theme of the documentation: the root of each document creates it the first time a component injects it.
 */
@ProvideIn('root')
export class ThemeService {
  /**
   * The theme currently applied, as set on `<html data-theme>` by `index.html`.
   */
  public readonly current = signal<Theme>(this._readTheme());
  /**
   * Key under which the theme chosen by the reader is stored. Also read by the inline script of
   * `index.html`, which applies the theme before the first paint.
   */
  private static readonly _storageKey = 'xaendar-docs-theme';

  /**
   * Switches between the light and the dark theme, and remembers the choice.
   */
  public toggle(): void {
    this.current.update(value => {
      const next = value === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset['theme'] = next;
      try {
        localStorage.setItem(ThemeService._storageKey, next);
      } catch {
        // Storage can be unavailable (e.g. blocked site data): the theme is still applied, it just won't be remembered
      }

      return next;
    });
  }

  /**
   * Reads the theme to apply: the stored one, otherwise the one of `<html data-theme>`, otherwise the dark one, which is
   * applied. The server, which has neither the storage nor the document, renders the dark one.
   *
   * @returns The theme.
   */
  private _readTheme(): Theme {
    if (!globalThis.document) {
      return 'dark';
    }

    let storageValue = ThemeService._readStoredTheme();
    if (storageValue === 'light' || storageValue === 'dark') {
      document.documentElement.dataset['theme'] = storageValue;
      return storageValue;
    }

    storageValue = document.documentElement.dataset['theme'];
    if (storageValue === 'light' || storageValue === 'dark') {
      return storageValue;
    }

    document.documentElement.dataset['theme'] = 'dark';
    return 'dark';
  }

  /**
   * Reads the theme the reader chose last.
   *
   * @returns The stored value, `null` when there is none or the storage can't be read (e.g. blocked site data, which
   *   makes reading it throw).
   */
  private static _readStoredTheme(): string | null | undefined {
    try {
      return localStorage.getItem(ThemeService._storageKey);
    } catch {
      return null;
    }
  }
}
