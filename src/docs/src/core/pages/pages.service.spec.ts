import { describe, expect, it } from 'vitest';
import { PagesService } from './pages.service';

describe('PagesService', () => {
  describe('pageOf', () => {
    it('displays the home page and the pages of the routes at their own path', () => {
      const pages = new PagesService();
      expect(pages.pageOf('')).toBe('');
      expect(pages.pageOf('signals/computed')).toBe('signals/computed');
      expect(pages.pageOf('reference/api')).toBe('reference/api');
    });

    it('displays every symbol of the API reference on the page of the symbols', () => {
      expect(new PagesService().pageOf('reference/api/core/signals/signal')).toBe('reference/api-symbol');
    });

    it('displays the not found page for the folders of the pages that are not paths, and for unknown paths', () => {
      const pages = new PagesService();
      expect(pages.pageOf('home')).toBe('not-found');
      expect(pages.pageOf('not-found')).toBe('not-found');
      expect(pages.pageOf('reference/api-symbol')).toBe('not-found');
      expect(pages.pageOf('nope')).toBe('not-found');
    });
  });

  // the modules of the pages are compiled at their first load: up to ten seconds on a cold cache,
  // with every spec running, beyond the default timeout of five seconds
  describe('loadPage', { timeout: 30_000 }, () => {
    // A module is evaluated once per file: this case runs first, before any other page is loaded
    it('loads the not found page, and not the home page, for the folder of the home page', async () => {
      await new PagesService().loadPage('home');
      expect(customElements.get('page-not-found')).toBeDefined();
      expect(customElements.get('page-home')).toBeUndefined();
    });

    it('loads the page of the symbols, and not the not found page, for a symbol of the API reference', async () => {
      await new PagesService().loadPage('reference/api/core/signals/signal');
      expect(customElements.get('page-reference-api-symbol')).toBeDefined();
    });

    it('loads the home page for the empty path', async () => {
      await new PagesService().loadPage('');
      expect(customElements.get('page-home')).toBeDefined();
    });
  });
});
