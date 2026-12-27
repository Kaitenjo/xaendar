import type { ApiPackage } from '../api.data';
import { BUILT_IN_ELEMENTS_MAIN } from './core-polyfills.snippets';

/**
 * The symbols of `@xaendar/core/polyfills`.
 */
export const CORE_POLYFILLS_API: ApiPackage = {
  name: '@xaendar/core/polyfills',
  symbols: [
    {
      name: 'loadBuiltInElements',
      kind: 'function',
      signature: 'function loadBuiltInElements(load: () => Promise<unknown>): Promise<void>',
      members: [
        {
          name: 'load',
          group: 'parameters',
          signature: 'load: () => Promise<unknown>'
        }
      ],
      usage: [
        { key: 'main', snippets: [BUILT_IN_ELEMENTS_MAIN] }
      ],
      guides: ['components/anatomy']
    }
  ]
};
