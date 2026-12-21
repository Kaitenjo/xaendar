import { compile } from '@xaendar/compiler';
import { compileServer, getServerDependencies } from '@xaendar/ssr-compiler';
import type { DevEnvironment, ViteDevServer } from 'vite';
import { generateServerStyleModule, generateServerTemplateModule, generateStyleModule, generateTemplateModule } from '../plugin/plugin-utils/plugin.utils';
import { isTransformedFile } from '../registry/transform-registry/transform-registry';
import type { XaendarPluginStrategy } from '../types/plugin-strategy.type';

/**
 * The strategy of the browser: templates compiled into DOM operations registered with `_defineRender` of
 * `@xaendar/core`, stylesheets as `CSSStyleSheet`, everything type-checked.
 */
export const CLIENT_STRATEGY: XaendarPluginStrategy = {
  compile,
  generateStyleModule,
  generateTemplateModule,
  server: false,
  registration: {
    define: '_defineRender',
    module: '@xaendar/core',
    styleExport: 'sheet'
  },
  typeCheck: true
};

/**
 * The strategy of the server rendering: templates compiled into functions writing HTML registered with
 * `_defineServerRender` of `@xaendar/ssr`, stylesheets as text, nothing type-checked, and the page reloaded when a
 * module only the server evaluates changes.
 */
export const SERVER_STRATEGY: XaendarPluginStrategy = {
  compile: compileServer,
  generateStyleModule: generateServerStyleModule,
  generateTemplateModule: generateServerTemplateModule,
  filterDependencies: getServerDependencies,
  server: true,
  registration: {
    define: '_defineServerRender',
    module: '@xaendar/ssr',
    styleExport: 'css'
  },
  typeCheck: false,
  hotUpdate: reloadPageForServerModule
};

/**
 * The `hotUpdate` of the strategy of the server rendering: a module only the server evaluates, such as its entry,
 * changes no module of the browser, so the page is reloaded, to be rendered again.
 *
 * The browser evaluates a module of the server once its own environment transformed it too (see the transform
 * registry). Its module graph does not tell: it also holds the modules its own only import or watch, such as a
 * component a `@hydrate` block loads later, or never. A file the modules of the server only read, such as a template or
 * a stylesheet, is no module of any environment: the browser follows it once its graph holds it, read by a module it
 * loaded.
 *
 * @param file - The changed file, which the server evaluates or reads.
 * @param environment - The environment of the server.
 * @param server - The dev server.
 */
function reloadPageForServerModule(file: string, environment: DevEnvironment, server: ViteDevServer): void {
  const client = server.environments.client;
  const followed = isTransformedFile(environment.name, file) ? isTransformedFile(client.name, file) : !!client.moduleGraph.getModulesByFile(file)?.size;
  if (!followed) {
    client.hot.send({ type: 'full-reload' });
  }
}
