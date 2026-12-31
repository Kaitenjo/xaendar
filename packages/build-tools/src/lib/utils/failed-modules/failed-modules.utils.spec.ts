import { describe, expect, it } from 'vitest';
import { findImportedModules } from './failed-modules.utils';

describe('findImportedModules()', () => {
  it('gives the modules of every environment, forgetting the ones the environment they failed in no longer imports', () => {
    const failed = new Map([
      ['client', new Map([['tabs?signals=', '/src/tabs.html'], ['card', '/src/card.html']])],
      ['ssr', new Map([['tabs?signals=', '/src/tabs.html'], ['menu', '/src/menu.html']])]
    ]);

    expect(findImportedModules(failed, (environment, id) => environment === 'ssr' || id === 'card')).toEqual(new Map([['card', '/src/card.html'], ['tabs?signals=', '/src/tabs.html'], ['menu', '/src/menu.html']]));
    expect(findImportedModules(failed, () => true)).toEqual(new Map([['card', '/src/card.html'], ['tabs?signals=', '/src/tabs.html'], ['menu', '/src/menu.html']]));

    expect(findImportedModules(failed, () => false)).toEqual(new Map());
    expect(findImportedModules(failed, () => true)).toEqual(new Map());
  });
});
