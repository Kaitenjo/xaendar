// @vitest-environment happy-dom
import { loadSignals } from '@xaendar/signals';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { withGuards } from '../../features/guards/guards.feature';
import { withPreloads } from '../../features/preloads/preloads.feature';
import { startRouter } from '../../testing';

/**
 * Whether the build is the one of the dev server.
 */
let dev: boolean;

vi.mock('../../utils/dev/dev.utils', async importOriginal => ({
  ...await importOriginal<typeof import('../../utils/dev/dev.utils')>(),
  get DEV() {
    return dev;
  }
}));

class Page extends HTMLElement {}

beforeAll(() => {
  loadSignals();
  customElements.define('unmatched-page', Page);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a path no route matches', () => {
  it.each([[[]], [[withGuards()]]])('is the page shown as any: a query typed keeps the focus, and the same URL is not asked again', async features => {
    vi.spyOn(console, 'warn').mockReturnValue();
    using app = await startRouter([{ path: 'admin', component: Page, ...(features.length ? { canActivate: [() => true] } : {}) }], { url: '/nowhere', features });
    await app.navigate('/nowhere?q=a');
    expect(app.navigation.intercepted!.focusReset).toBe('manual');
    expect(await app.navigate('/nowhere?q=a')).toBe('same-url');
  });
});

describe('the warning of a path no route matches', () => {
  it('tells it in development, for a table without guards', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    dev = true;
    using app = await startRouter([{ path: '', component: Page }, { path: 'about', component: Page }]);
    await app.navigate('/about');
    expect(warn).not.toHaveBeenCalled();

    await app.navigate('/abuot?x=1');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('no route matches "/abuot"');
  });

  it('tells it in development for a table with guards, never for a navigation refused nor a path a ** route takes', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    dev = true;
    {
      using app = await startRouter([{ path: '', component: Page }, { path: 'private', component: Page, canActivate: [() => false] }, { path: 'old', redirectTo: '/gone' }], { url: '/private', features: [withGuards()] });
      expect(warn).not.toHaveBeenCalled();
      await app.navigate('/old');
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain('"/gone"');
    }

    using app = await startRouter([{ path: '', component: Page }, { path: '**', component: Page, preload: { value: () => 1 } }], { features: [withPreloads()] });
    await app.navigate('/anything');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('tells nothing out of development', async () => {
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    dev = false;
    {
      using app = await startRouter([{ path: '', component: Page }]);
      await app.navigate('/nowhere');
    }

    using app = await startRouter([{ path: '', component: Page, canActivate: [() => true] }], { features: [withGuards()] });
    await app.navigate('/nowhere');

    expect(warn).not.toHaveBeenCalled();
  });
});
