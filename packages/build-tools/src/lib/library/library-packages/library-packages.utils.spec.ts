import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build, createLogger } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearMetadataRegistry, registerMetadata } from '../../registry/metadata-registry/metadata-registry';
import { toPosixPath } from '../../utils/path/path.utils';
import { createPackagesPlugin } from './library-packages.utils';

/**
 * The files of the workspace: the packages installed in its `node_modules`, a library beside the one built and a module
 * its libraries share.
 */
const FILES: Record<string, string> = {
  'package.json': '{ "name": "ws" }',
  'shared/half.js': 'export const half = value => value / 2;',
  'kit/package.json': '{ "name": "@acme/kit" }',
  'kit/src/badge.xd.component.js': 'export const badge = "badge";',
  'node_modules/@acme/icons/package.json': '{ "name": "@acme/icons", "main": "index.js", "xaendar": { "manifest": "./xaendar-manifest.json" } }',
  'node_modules/@acme/icons/index.js': 'export const icon = "icon";',
  'node_modules/shouter/package.json': '{ "name": "shouter", "main": "dist/index.js" }',
  'node_modules/shouter/dist/package.json': '{ "type": "module" }',
  'node_modules/shouter/dist/index.js': 'export { up as shout } from "upper";',
  'node_modules/upper/package.json': '{ "name": "upper", "main": "index.js" }',
  'node_modules/upper/index.js': 'export const up = text => text.toUpperCase();',
  'node_modules/lazy/package.json': '{ "name": "lazy", "main": "index.js" }',
  'node_modules/lazy/index.js': 'export const lazy = "lazy";',
  'node_modules/wrapper/package.json': '{ "name": "wrapper", "main": "index.js" }',
  'node_modules/wrapper/index.js': 'export { icon } from "@acme/icons";',
  'ui/package.json': '{ "name": "@acme/ui" }'
};

/**
 * The folder of the workspace.
 */
let workspace: string;

beforeEach(() => {
  workspace = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-library-packages-'))));
  for (const [path, content] of Object.entries(FILES)) {
    write(path, content);
  }
});

afterEach(() => {
  clearMetadataRegistry();
  rmSync(workspace, { recursive: true, force: true });
});

/**
 * Writes a file of the workspace.
 *
 * @param path - Its path, relative to the workspace.
 * @param content - Its content.
 */
function write(path: string, content: string): void {
  mkdirSync(dirname(`${workspace}/${path}`), { recursive: true });
  writeFileSync(`${workspace}/${path}`, content);
}

/**
 * Builds the library `@acme/ui` with the plugin, its module holding some code.
 *
 * @param code - The code of its module.
 * @param external - The packages left out of the build.
 * @returns The warnings of the build.
 */
async function buildModule(code: string, external: string[] = []): Promise<string[]> {
  write('ui/src/public-api.js', code);
  const root = `${workspace}/ui`;
  const entry = `${root}/src/public-api.js`;
  const customLogger = createLogger('silent');
  const warn = vi.spyOn(customLogger, 'warn');
  await build({ configFile: false, root, customLogger, plugins: [createPackagesPlugin({ name: '@acme/ui', root, entry, ssr: false, customElements: [] })], build: { write: false, lib: { entry, formats: ['es'] }, rolldownOptions: { external } } });
  return warn.mock.calls.map(([message]) => message);
}

describe('createPackagesPlugin()', () => {
  it('fails on a compiled library the package.json does not declare, whichever module imports it', async () => {
    const message = '@acme/ui uses the components or the directives of @acme/icons, which its package.json does not declare: its package would hold a copy of them, which an application using @acme/icons too would define twice. Add @acme/icons to the peerDependencies or to the dependencies of @acme/ui';

    await expect(buildModule('export { icon } from "@acme/icons";')).rejects.toThrow(message);
    await expect(buildModule('export { icon } from "wrapper";')).rejects.toThrow(message);
  });

  it('fails on a component of another library of the workspace, compiled from its sources', async () => {
    registerMetadata('BadgeComponent', { type: 'component', className: 'BadgeComponent', selector: 'ui-badge', modulePath: `${workspace}/kit/src/badge.xd.component.js` } as never);

    await expect(buildModule('export { badge } from "../../kit/src/badge.xd.component.js";')).rejects.toThrow('@acme/ui uses the components or the directives of @acme/kit, which its package.json does not declare');
  });

  it('warns once of the other packages the modules of the library import, not of the ones those import', async () => {
    const warnings = await buildModule('export { shout } from "shouter";\nexport const load = () => import("lazy");');

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('The package of @acme/ui holds a copy of the code of lazy, shouter, which its package.json does not declare: an application using it too loads it twice. Add it to the dependencies or to the peerDependencies of @acme/ui, unless the copy is meant');
  });

  it('says nothing of the packages left out of the build, the modules of the library and of its workspace, and the ones that are no file', async () => {
    write('ui/src/card.js', 'export const card = "card";');

    expect(await buildModule('export { icon } from "@acme/icons";\nexport { card } from "./card.js";\nexport { half } from "../../shared/half.js";\nexport { default as text } from "./card.js?raw";', ['@acme/icons'])).toEqual([]);
  });

  it('leaves the failure of the build as it is', async () => {
    await expect(buildModule('export { icon } from "@acme/icons";\nexport { missing } from "./missing.js";')).rejects.toThrow('./missing.js');
  });
});
