import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    delete document.documentElement.dataset['theme'];
  });

  // The browser hydrates the HTML of the server, which knows nothing of the reader: the icon of the top bar must be the
  // one it rendered
  it('starts dark, as the server renders it, whatever the reader chose', () => {
    localStorage.setItem('xaendar-docs-theme', 'light');
    document.documentElement.dataset['theme'] = 'light';
    const theme = new ThemeService();

    expect(theme.current.get()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('light');
  });

  it('applies the theme the reader chose last once it follows the document, and remembers a new choice', () => {
    localStorage.setItem('xaendar-docs-theme', 'light');
    const theme = new ThemeService();
    theme.followDocument();

    expect(theme.current.get()).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
    theme.toggle();
    expect(theme.current.get()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(localStorage.getItem('xaendar-docs-theme')).toBe('dark');
  });

  it('applies and switches the theme when the storage of the site is blocked', () => {
    const blocked = (): never => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    document.documentElement.dataset['theme'] = 'light';
    const theme = new ThemeService();
    theme.followDocument();

    expect(theme.current.get()).toBe('light');
    theme.toggle();
    expect(theme.current.get()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });

  it('applies the dark theme when neither the storage nor the document holds one', () => {
    const theme = new ThemeService();
    theme.followDocument();

    expect(theme.current.get()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });
});
