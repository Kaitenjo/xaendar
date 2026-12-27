import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build } from 'tsup';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { collectBundledPackages, NOTICES_FILE, writeNotices } from './third-party-notices.ts';

/**
 * The folder of the project bundled, removed after each test.
 */
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-notices-'));
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

/**
 * Writes a package into `node_modules`, whose module exports `value`.
 *
 * @param path - Its folder, from the one of the project.
 * @param name - Its name.
 * @param files - Its other files, by name.
 */
function writePackage(path: string, name: string, files: Record<string, string>): void {
  write(`${path}/package.json`, JSON.stringify({ name, version: '1.0.0', license: 'MIT', main: 'index.js', sideEffects: false }));
  write(`${path}/index.js`, `export const value = '${name}';`);
  for (const [file, content] of Object.entries(files)) {
    write(`${path}/${file}`, content);
  }
}

/**
 * Writes a file of the project.
 *
 * @param path - Its path, from the folder of the project.
 * @param content - Its content.
 */
function write(path: string, content: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
}

/**
 * Bundles the entry of the project and writes the notices beside the bundle.
 *
 * @param entry - The code of the entry.
 * @returns The notices.
 */
async function bundle(entry: string): Promise<string> {
  write('entry.js', entry);
  const folders = new Set<string>();
  await build({ entry: { bundle: join(root, 'entry.js') }, outDir: join(root, 'out'), config: false, silent: true, format: ['cjs'], noExternal: [/.*/], esbuildPlugins: [collectBundledPackages(folders)] });
  writeNotices(folders, join(root, 'out'));
  return readFileSync(join(root, 'out', NOTICES_FILE), 'utf-8');
}

describe('third-party notices', () => {
  it('lists each package bundled, nested ones too, with the texts of its licenses', async () => {
    writePackage('node_modules/zeta', 'zeta', { 'License.txt': '\uFEFFCopyright (c) Zeta\r\nMIT\r\n', 'ThirdPartyNoticeText.txt': 'Code of others' });
    writePackage('node_modules/@scope/alpha', '@scope/alpha', { 'LICENSE-MIT': 'Copyright (c) Alpha' });
    writePackage('node_modules/zeta/node_modules/beta', 'beta', { COPYING: 'Copyright (c) Beta' });
    write('node_modules/zeta/index.js', 'import { value as beta } from \'beta\'; export const value = `zeta ${beta}`;');

    const notices = await bundle('import { value } from \'zeta\'; import { value as alpha } from \'@scope/alpha\'; console.log(value, alpha);');

    expect(notices.split(/\n=+\n\n/).slice(1)).toEqual([
      '@scope/alpha 1.0.0 (MIT)\n\nCopyright (c) Alpha\n',
      'beta 1.0.0 (MIT)\n\nCopyright (c) Beta\n',
      'zeta 1.0.0 (MIT)\n\nCopyright (c) Zeta\nMIT\n\nCode of others\n'
    ]);
  });

  it('lists the package whose code vscode-uri is published with', async () => {
    writePackage('node_modules/vscode-uri', 'vscode-uri', { LICENSE: 'Copyright (c) Uri' });
    writePackage('node_modules/path-browserify', 'path-browserify', { LICENSE: 'Copyright (c) Path' });

    expect(await bundle('import { value } from \'vscode-uri\'; console.log(value);')).toContain('path-browserify 1.0.0 (MIT)\n\nCopyright (c) Path\n');
  });

  it('leaves out a package whose code the bundle does not hold', async () => {
    writePackage('node_modules/unused', 'unused', { LICENSE: 'Copyright (c) Unused' });

    expect(await bundle('import { value } from \'unused\'; console.log(1);')).not.toContain('unused');
  });

  it('stops the build for a package without a license', async () => {
    writePackage('node_modules/unlicensed', 'unlicensed', {});

    await expect(bundle('import { value } from \'unlicensed\'; console.log(value);')).rejects.toThrow('unlicensed@1.0.0 is bundled, but its folder holds no license');
  });
});
