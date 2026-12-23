import { describe, expect, it } from 'vitest';
import { generateI18nModule } from './i18n-module.utils';

/**
 * The locales of an application, whose catalog holds an id named as the prototype of the objects.
 */
const RUNTIME = { sourceLocale: 'en', catalogs: new Map([['it', '{"__proto__":"Ciao","quote":"\\"</script>"}'], ['pt-BR', '{}']]) };

/**
 * Evaluates a module, its imports giving their specifier.
 */
const evaluate = (code: string): Promise<{ default: never }> => import(`data:text/javascript,${encodeURIComponent(code.replaceAll('import(', '('))}`);

describe('generateI18nModule()', () => {
  it('writes the locales with the import of the catalog of each, and their bases', async () => {
    const code = generateI18nModule('\0virtual:xaendar-i18n', { ...RUNTIME, bases: { en: '/en/', it: '/it/', 'pt-BR': '/pt-BR/' } })!;

    expect(code).toContain('"it": () => import("virtual:xaendar-i18n/messages-it")');
    const { sourceLocale, locales, bases } = (await evaluate(code)).default as { sourceLocale: string, locales: Record<string, () => string>, bases: object };
    expect(sourceLocale).toBe('en');
    expect(Object.keys(locales)).toEqual(['it', 'pt-BR']);
    expect(locales['pt-BR']()).toBe('virtual:xaendar-i18n/messages-pt-BR');
    expect(bases).toEqual({ en: '/en/', it: '/it/', 'pt-BR': '/pt-BR/' });
  });

  it('writes no base when the URLs do not tell the locale', async () => {
    expect((await evaluate(generateI18nModule('\0virtual:xaendar-i18n', RUNTIME)!)).default).toHaveProperty('bases', undefined);
  });

  it('writes a catalog as it is, whatever its ids', async () => {
    const catalog = (await evaluate(generateI18nModule('\0virtual:xaendar-i18n/messages-it', RUNTIME)!)).default as object;

    expect(Object.entries(catalog)).toEqual([['__proto__', 'Ciao'], ['quote', '"</script>']]);
    expect(Object.getPrototypeOf(catalog)).toBe(Object.prototype);
  });

  it('writes no other module', () => {
    expect(generateI18nModule('\0virtual:xaendar-i18n/messages-fr', RUNTIME)).toBeUndefined();
    expect(generateI18nModule('/src/main.ts', RUNTIME)).toBeUndefined();
  });
});
