import type { types as BabelTypes, PluginAPI, PluginObject } from '@babel/core';

/**
 * The entry of `@xaendar/core` exporting the function applying the decorators, and nothing else.
 */
export const DECORATOR_HELPER_MODULE = '@xaendar/core/apply-decorators';

/**
 * The helper of Babel applying the decorators, which {@link DECORATOR_HELPER_MODULE} exports as `_applyDecs2311`.
 */
const DECORATOR_HELPER = 'applyDecs2311';

/**
 * The Babel plugin making the modules it transpiles import the function applying the decorators from
 * {@link DECORATOR_HELPER_MODULE}, where Babel would declare its own in each module declaring a decorated class (about
 * 5 kB each). The modules of an application and the ones of the libraries it uses, which leave `@xaendar/core` to it,
 * share that one. The other helpers, small and seldom used, stay in the modules, as Babel writes them.
 *
 * N.B. Deliberate: an entry of its own, not the main one, which reads `HTMLElement` as it is evaluated: a class of the
 * user with a decorator, imported by the entry of the server before it calls `loadServerDom()`, would stop the server.
 *
 * @param api - The API of Babel.
 * @returns The plugin.
 */
export function importDecoratorHelper({ types }: PluginAPI): PluginObject {
  return {
    name: 'xaendar-decorator-helper',
    pre(file) {
      let local: BabelTypes.Identifier | undefined;
      file.set('helperGenerator', (name: string) => {
        if (name !== DECORATOR_HELPER) {
          return undefined;
        }

        if (!local) {
          local = file.scope.generateUidIdentifier(name);
          const specifier = types.importSpecifier(local, types.identifier(`_${name}`));
          const [declaration] = file.path.unshiftContainer('body', types.importDeclaration([specifier], types.stringLiteral(DECORATOR_HELPER_MODULE)));
          file.scope.registerDeclaration(declaration);
        }

        return types.cloneNode(local);
      });
    }
  };
}
