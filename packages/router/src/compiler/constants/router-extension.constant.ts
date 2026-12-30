import type { ExtensionDirective } from '@xaendar/compiler/extension';
import { defineExtension, EXTENSION_API_VERSION } from '@xaendar/compiler/extension/define';
import { checkRoutesModule } from '../states/check-routes-module.state';
import { checkTarget } from '../states/check-target.state';
import { colorTarget } from '../states/color-target.state';
import { completeTarget } from '../states/complete-target.state';
import { defineTarget } from '../states/define-target.state';
import { hoverTarget } from '../states/hover-target.state';
import { ROUTER_MODULE } from './router-module.constant';

/**
 * What the extension knows of a directive taking a target in its `to`.
 */
const TARGET_DIRECTIVE = {
  module: '@xaendar/router-directives',
  check: checkTarget,
  editor: { complete: completeTarget, hover: hoverTarget, definition: defineTarget, semanticTokens: colorTarget }
} satisfies Omit<ExtensionDirective, 'name'>;

/**
 * The compiler extension of `@xaendar/router`, which a project gets by installing the router (`xaendar.compilerExtension` in
 * its `package.json`).
 *
 * In the templates it looks after the target of `@@routerLink` and `@@prefetch` (`to`), from the table of routes the
 * application registers (`Register`): the types of the router accept or refuse a target, the extension writes their error as a
 * sentence with the route meant, and gives the editor the routes to complete a target with, what a target leads to, and the
 * colors of its segments. In the modules it warns about the mistakes of the tables written with `defineRoutes`, the ones
 * `checkRoutes` of `@xaendar/router/testing` finds.
 */
export const routerExtension = defineExtension({
  name: ROUTER_MODULE,
  apiVersion: EXTENSION_API_VERSION,
  directives: [
    { ...TARGET_DIRECTIVE, name: 'RouterLinkDirective' },
    { ...TARGET_DIRECTIVE, name: 'PrefetchDirective' }
  ],
  checkModule: checkRoutesModule,
  checkModuleImports: [ROUTER_MODULE]
});
