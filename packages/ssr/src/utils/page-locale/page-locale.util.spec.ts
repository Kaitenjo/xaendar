import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

const KEY = Symbol.for('xaendar.locale');

/**
 * What the code of a page reads the locale with.
 */
const read = () => (globalThis as { [KEY]?: () => string | undefined })[KEY]?.();

beforeAll(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, KEY);
});

/**
 * Loads the module anew, as a server starting.
 */
async function load() {
  vi.resetModules();
  const { runInLocale, toPageLocale } = await import('./page-locale.util');
  const { _setComponentRuntime } = await import('@xaendar/core');
  return { runInLocale, toPageLocale, _setComponentRuntime };
}

describe('toPageLocale', () => {
  it('gives the tag in its canonical form, and fails one that is not a language tag, naming it', async () => {
    const { toPageLocale } = await load();

    expect(toPageLocale('pt-br')).toBe('pt-BR');
    for (const locale of ['', 'it IT', '../it']) {
      expect(() => toPageLocale(locale)).toThrow(new RangeError(`The locale "${locale}" of the page is not a language tag (a BCP 47 tag, such as "it" or "pt-BR"): choose it among the ones of the application, with negotiateLocale of @xaendar/common`));
    }
  });
});

describe('runInLocale', () => {
  it('gives each page its locale across its awaits, and none out of them', async () => {
    const { runInLocale } = await load();
    expect(read()).toBeUndefined();
    const page = async (): Promise<unknown[]> => {
      const seen = [read()];
      for (let i = 0; i < 3; i++) {
        await new Promise(resolve => setTimeout(resolve));
        seen.push(read());
      }

      return seen;
    };

    const pages = await Promise.all([runInLocale('it', page), runInLocale('en', page)]);

    expect(pages).toEqual([['it', 'it', 'it', 'it'], ['en', 'en', 'en', 'en']]);
    expect(read()).toBeUndefined();
  });

  it.each([['no process', undefined], ['a process without getBuiltinModule', {}], ['a process without the module', { getBuiltinModule: () => undefined }]])('reads the locale of the runtime of the page rendering on %s', async (_case, process) => {
    const { runInLocale, _setComponentRuntime } = await load();
    vi.stubGlobal('process', process);

    const result = runInLocale('it', () => {
      const previous = _setComponentRuntime({ locale: 'it' } as never);
      const seen = read();
      _setComponentRuntime(previous);
      return seen;
    });

    expect(result).toBe('it');
    expect(read()).toBeUndefined();
  });
});
