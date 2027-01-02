import { createRegistry } from '@xaendar/compiler';
import { describe, expect, it } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { createConfigureVitestHook } from './configure-vitest';

/**
 * Asks the hook whether Vitest keeps a module in its cache.
 *
 * @param id - The id of the module.
 * @param sourceCode - Its text.
 * @param state - The state of the plugin the hook reads.
 * @returns What the function the hook defines answers: `false` for a module transformed at each run.
 */
function createKey(id: string, sourceCode = 'export {};', state: Partial<XaendarPluginState> = {}): false | undefined {
  const keys = new Array<false | undefined>();
  createConfigureVitestHook(state as XaendarPluginState)({
    defineCacheKeyGenerator: generator => keys.push(generator({ id, sourceCode }))
  });

  expect(keys).toHaveLength(1);
  return keys[0];
}

describe('createConfigureVitestHook()', () => {
  it('keeps the files naming WebComponent out of the cache of Vitest, whatever their name and their query', () => {
    const source = '@WebComponent({ selector: \'app-card\' })\nexport class Card extends BaseComponent {}';

    expect(createKey('/project/src/card/card.xd.component.ts', source)).toBe(false);
    expect(createKey('/project/src/card/card.xd.component.ts?v=1', source)).toBe(false);
    expect(createKey('/project/src/card/card.ts', source)).toBe(false);
  });

  it('keeps the virtual modules of the plugin out of it', () => {
    expect(createKey('\0virtual:xaendar-template:/project/src/card/card.xd.component.html?signals=count')).toBe(false);
    expect(createKey('\0virtual:xaendar-style:path=/project/src/card/card.css')).toBe(false);
  });

  it('keeps the modules an extension may transform out of it, but the ones @xaendar/i18n leaves alone without its option', () => {
    const load = (name: string) => ({ registry: createRegistry([{ name, apiVersion: 1, transformModule: () => undefined }]) }) as unknown as XaendarPluginState['extensions'];
    const extensions = load('messages');

    expect(createKey('/project/src/store.ts', undefined, { extensions })).toBe(false);
    expect(createKey('/project/node_modules/library/index.js', undefined, { extensions })).toBeUndefined();
    expect(createKey('/project/src/store.ts', undefined, { extensions: load('@xaendar/i18n'), extensionOptions: { '@xaendar/i18n': {} } })).toBe(false);
    expect(createKey('/project/src/store.ts', undefined, { extensions: load('@xaendar/i18n') })).toBeUndefined();
  });

  it('leaves any other module in it', () => {
    expect(createKey('/project/src/store.ts')).toBeUndefined();
    expect(createKey('/project/node_modules/library/index.js', '// WebComponent')).toBeUndefined();
  });

  it('leaves alone a version of Vitest with no key to define', () => {
    expect(() => createConfigureVitestHook({} as XaendarPluginState)({})).not.toThrow();
  });
});
