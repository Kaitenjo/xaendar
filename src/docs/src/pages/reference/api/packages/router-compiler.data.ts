import type { ApiPackage } from '../api.data';

/**
 * The symbols of `@xaendar/router/compiler`.
 */
export const ROUTER_COMPILER_API: ApiPackage = {
  name: '@xaendar/router/compiler',
  symbols: [
    {
      name: 'routerExtension',
      kind: 'constant',
      signature: 'const routerExtension: CompilerExtension',
      guides: ['patterns/router', 'tools/compiler-extensions', 'tools/language-service']
    }
  ]
};
