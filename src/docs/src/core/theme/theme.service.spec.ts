import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    delete document.documentElement.dataset['theme'];
  });

  it('applies the theme the reader chose last, and remembers a new choice', () => {
    localStorage.setItem('xaendar-docs-theme', 'light');
    const theme = new ThemeService();

    expect(theme.current.get()).toBe('light');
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

    expect(theme.current.get()).toBe('light');
    theme.toggle();
    expect(theme.current.get()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
  });
});
