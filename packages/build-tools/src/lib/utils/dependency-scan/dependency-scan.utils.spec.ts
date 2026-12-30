import { createRegistry } from '@xaendar/compiler/extension';
import { fakeExtension } from '@xaendar/compiler/testing';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ModuleKind, ModuleResolutionKind } from 'typescript';
import { createServer } from 'vite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NodeCompilerHost } from '../../models/node-compiler-host/node-compiler-host.model';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { toPosixPath } from '../path/path.utils';
import { createDependencyScanPlugin } from './dependency-scan.utils';

describe('createDependencyScanPlugin()', () => {
  let root: string;

  /**
   * Writes some files into the project.
   */
  const write = (files: Record<string, string>): void => {
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    }
  };

  /**
   * Writes a component.
   */
  const component = (selector: string, className: string, imports = ''): string => `import { CustomElement, WebComponent } from '@xaendar/core';\n${imports}@WebComponent({ selector: '${selector}', templateUrl: './${selector}.xd.component.html' })\nexport class ${className} extends CustomElement { }\n`;

  /**
   * Creates the state of the plugin, with an alias leading to a library of the workspace.
   */
  const createState = (): Parameters<typeof createDependencyScanPlugin>[0] => ({
    host: new NodeCompilerHost(),
    compilerOptions: { module: ModuleKind.ESNext, moduleResolution: ModuleResolutionKind.Bundler, paths: { '@acme/ui': [`${root}/libs/ui/public-api.ts`] } }
  });

  /**
   * Runs the plugin on a component, as the search of Vite does.
   */
  const run = (code: string, state = createState(), id = `${root}/src/app-root/app-root.xd.component.ts`): Promise<{ code: string } | null> => {
    const { handler } = createDependencyScanPlugin(state).transform as unknown as { handler: (code: string, id: string) => Promise<{ code: string } | null> };
    return handler(code, id);
  };

  beforeEach(() => {
    root = toPosixPath(realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-scan-'))));
  });

  afterEach(() => rmSync(root, { recursive: true }));

  it('adds to a component the modules its template imports, a lazy one included', async () => {
    write({
      'src/app-root/app-root.xd.component.html': "@import { Chart } from '../chart/chart.xd.component';\n@import lazy { AcmeCard, label } from '@acme/ui';\n@import { format } from 'acme-dates';\n@import { gone } from './gone';\n<p></p>",
      'src/chart/chart.xd.component.ts': component('x-chart', 'Chart'),
      'libs/ui/public-api.ts': 'export {};',
      'node_modules/acme-dates/package.json': '{ "name": "acme-dates", "types": "index.d.ts" }',
      'node_modules/acme-dates/index.d.ts': 'export declare const format: () => string;'
    });
    const code = component('app-root', 'AppRoot');

    expect(await run(code)).toEqual({ code: `${code}\nimport "./../chart/chart.xd.component.ts";\nimport "./../../libs/ui/public-api.ts";\nimport "acme-dates";\n`, map: null });
  });

  it('writes the same imports for a component named with backslashes, as on Windows', async () => {
    write({
      'src/app-root/app-root.xd.component.html': "@import { Chart } from '../chart/chart.xd.component';\n<x-chart />",
      'src/chart/chart.xd.component.ts': component('x-chart', 'Chart')
    });

    const scanned = await run(component('app-root', 'AppRoot'), createState(), `${root}/src/app-root/app-root.xd.component.ts`.replaceAll('/', '\\'));

    expect(scanned?.code).toMatch(/\nimport "\.\/\.\.\/chart\/chart\.xd\.component\.ts";\n$/);
  });

  it('adds the module of a class of a compiled library, which the module of the template imports', async () => {
    const card = 'card/card.xd.component#Card';
    write({
      'src/app-root/app-root.xd.component.html': "@import { Card, SIZE } from '@acme/kit';\n<acme-card />",
      'node_modules/@acme/kit/package.json': JSON.stringify({ name: '@acme/kit', version: '1.0.0', exports: { '.': { types: './index.d.ts' }, './card/card.xd.component': { types: './card.d.ts' } }, xaendar: { manifest: './xaendar-manifest.json' } }),
      'node_modules/@acme/kit/index.d.ts': 'export declare class Card { }\nexport declare const SIZE: number;',
      'node_modules/@acme/kit/card.d.ts': 'export declare class Card { }',
      'node_modules/@acme/kit/xaendar-manifest.json': JSON.stringify({
        schemaVersion: 2, name: '@acme/kit', version: '1.0.0', xaendar: '1.2.0', ssr: false,
        exports: { '.': { Card: card }, './card/card.xd.component': { Card: card } },
        declarations: { [card]: { type: 'component', className: 'Card', selector: 'acme-card', module: './card/card.xd.component', types: './card.d.ts', inputs: [], events: [] } },
        selectors: ['acme-card']
      })
    });

    expect((await run(component('app-root', 'AppRoot')))?.code).toMatch(/\nimport "@acme\/kit\/card\/card\.xd\.component";\nimport "@acme\/kit";\n$/);
  });

  it('adds the helpers the code of an extension of the compiler names', async () => {
    write({ 'src/app-root/app-root.xd.component.html': '@shout (name()) { <b>{loud}</b> }' });
    const state = { ...createState(), extensions: { registry: createRegistry([fakeExtension]) } as XaendarPluginState['extensions'] };

    expect((await run(component('app-root', 'AppRoot'), state))?.code).toContain("\nimport { _shout, _shoutBang } from '@acme/fake/runtime';");
  });

  it('has Vite find, before any page asks for them, the packages only the templates lead to, through a library of the workspace too', async () => {
    const dependency = (name: string): Record<string, string> => ({
      [`node_modules/${name}/package.json`]: JSON.stringify({ name, version: '1.0.0', type: 'module', exports: { '.': { types: './index.d.ts', default: './index.js' } } }),
      [`node_modules/${name}/index.js`]: 'export const format = () => "";\nexport class CustomElement { }\nexport const WebComponent = () => () => undefined;',
      [`node_modules/${name}/index.d.ts`]: 'export declare const format: () => string;'
    });
    write({
      ...dependency('@xaendar/core'), ...dependency('acme-dates'), ...dependency('acme-numbers'), ...dependency('acme-unused'),
      'src/index.html': '<script type="module" src="./main.ts"></script>',
      'src/main.ts': "import './app-root/app-root.xd.component';",
      'src/app-root/app-root.xd.component.ts': component('app-root', 'AppRoot'),
      'src/app-root/app-root.xd.component.html': "@import { Card } from '@acme/ui';\n@import { format } from 'acme-dates';\n<x-card />",
      'src/other/other.xd.component.ts': component('x-other', 'Other', "import 'acme-unused';\n"),
      'libs/ui/public-api.ts': "export { Card } from './card/x-card.xd.component';",
      'libs/ui/card/x-card.xd.component.ts': component('x-card', 'Card'),
      'libs/ui/card/x-card.xd.component.html': "@import { format } from 'acme-numbers';\n<p></p>"
    });
    const server = await createServer({
      root: `${root}/src`, cacheDir: `${root}/.vite`, configFile: false, logLevel: 'silent', server: { middlewareMode: true, ws: false },
      optimizeDeps: { rolldownOptions: { plugins: [createDependencyScanPlugin(createState())] } }
    });
    try {
      const { depsOptimizer } = server.environments.client;
      await depsOptimizer!.scanProcessing;

      expect(Object.keys({ ...depsOptimizer!.metadata.discovered, ...depsOptimizer!.metadata.optimized }).toSorted()).toEqual(['@xaendar/core', 'acme-dates', 'acme-numbers']);
    } finally {
      await server.close();
    }
  });

  it.each([
    ['a module without components', 'export const value = 1;', undefined],
    ['a component without a selector', "import { CustomElement, WebComponent } from '@xaendar/core';\n@WebComponent({ templateUrl: './app-root.xd.component.html' })\nexport class AppRoot extends CustomElement { }", undefined],
    ['a component without a template', "import { CustomElement, WebComponent } from '@xaendar/core';\n@WebComponent({ selector: 'app-button', extends: 'button' })\nexport class AppButton extends CustomElement { }", undefined],
    ['a template not written yet', component('app-root', 'AppRoot'), undefined],
    ['a template with an error', component('app-root', 'AppRoot'), "@import { format } from 'acme-dates';\n@if (a {"]
  ])('leaves %s as it is', async (_title, code, template) => {
    if (template) {
      write({ 'src/app-root/app-root.xd.component.html': template });
    }

    expect(await run(code)).toBeNull();
  });
});
