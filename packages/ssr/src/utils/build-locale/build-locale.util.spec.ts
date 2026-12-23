import { afterEach, describe, expect, it, vi } from 'vitest';
import { readBuildLocale } from './build-locale.util';

afterEach(() => vi.unstubAllGlobals());

describe('readBuildLocale', () => {
  it('gives what the build defined', () => {
    vi.stubGlobal('__XAENDAR_I18N__', { locale: 'it', dir: 'ltr', base: '/it/' });

    expect(readBuildLocale()).toEqual({ locale: 'it', dir: 'ltr', base: '/it/' });
  });

  it('gives nothing where nothing defines it, or it holds nothing', () => {
    expect(readBuildLocale()).toBeUndefined();
    vi.stubGlobal('__XAENDAR_I18N__', undefined);
    expect(readBuildLocale()).toBeUndefined();
    vi.stubGlobal('__XAENDAR_I18N__', null);
    expect(readBuildLocale()).toBeUndefined();
  });
});
