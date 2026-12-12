import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouterService } from './router.service';

/**
 * Waits for the browser to tell that the hash of the location changed.
 */
const hashChanged = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

describe('RouterService', () => {
  afterEach(() => vi.restoreAllMocks());

  it('scrolls to the top of each page the reader moves to, and not on a switch of language', async () => {
    location.hash = '#/en/signals/computed';
    await hashChanged();
    const scrollTo = vi.spyOn(globalThis, 'scrollTo').mockImplementation(() => undefined);
    const router = new RouterService();
    router.followLocation();
    expect(router.path()).toBe('signals/computed');
    expect(router.hasNavigated()).toBe(false);

    router.switchLang('it');
    await hashChanged();
    expect(router.lang()).toBe('it');
    expect(router.path()).toBe('signals/computed');
    expect(scrollTo).not.toHaveBeenCalled();
    expect(router.hasNavigated()).toBe(false);

    router.navigate('signals/effects');
    await hashChanged();
    expect(router.path()).toBe('signals/effects');
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0 });
    expect(router.hasNavigated()).toBe(true);
  });
});
