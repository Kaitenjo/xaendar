import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copyLibraryTexts } from './library-texts.utils';

/**
 * The folder of the workspace, holding the library in `ui` and its package in `dist`.
 */
let workspace: string;

beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), 'xaendar-library-texts-'));
  mkdirSync(join(workspace, 'ui'));
  mkdirSync(join(workspace, 'dist'));
});

afterEach(() => {
  rmSync(workspace, { recursive: true, force: true });
});

/**
 * Copies the texts of the library, its folder and the one of the workspace holding some files.
 *
 * @param library - The names of the files of the library.
 * @param root - The names of the files of the workspace.
 * @returns The names of the files of the package.
 */
async function copyTexts(library: readonly string[], root: readonly string[] = []): Promise<string[]> {
  library.forEach(name => writeFileSync(join(workspace, 'ui', name), `library ${name}`));
  root.forEach(name => writeFileSync(join(workspace, name), `workspace ${name}`));
  await copyLibraryTexts(join(workspace, 'ui'), workspace, join(workspace, 'dist'));
  return readdirSync(join(workspace, 'dist')).sort();
}

describe('copyLibraryTexts()', () => {
  it.each(['README.md', 'readme.markdown', 'README.it.md', 'README', 'LICENSE', 'LICENSE.txt', 'LICENCE', 'LICENSE-MIT', 'LICENSE-APACHE.txt', 'LICENSE-APACHE-2.0', 'LICENSE.MIT', 'COPYING', 'COPYING.LESSER', 'NOTICE', 'CHANGELOG.md'])('copies %s', async name => {
    expect(await copyTexts([name])).toEqual([name]);
    expect(readFileSync(join(workspace, 'dist', name), 'utf-8')).toBe(`library ${name}`);
  });

  it('leaves the other files and folders, a module or a template named as a text included', async () => {
    mkdirSync(join(workspace, 'ui/changelog'));

    expect(await copyTexts(['package.json', 'notice.ts', 'notice.xd.component.html', 'notice.css', 'readme-generator.js', 'changelog.config.json', 'README.md~', 'licenses.md', 'tsconfig.json'])).toEqual([]);
  });

  it('copies the license of the workspace, and none of its other texts, for a library without one', async () => {
    expect(await copyTexts(['README.md', 'NOTICE'], ['LICENSE.txt', 'README.md', 'CHANGELOG.md', 'NOTICE'])).toEqual(['LICENSE.txt', 'NOTICE', 'README.md']);
    expect(readFileSync(join(workspace, 'dist/LICENSE.txt'), 'utf-8')).toBe('workspace LICENSE.txt');
    expect(readFileSync(join(workspace, 'dist/NOTICE'), 'utf-8')).toBe('library NOTICE');
  });

  it('keeps the license of the library alone when it has one, linked too', async () => {
    writeFileSync(join(workspace, 'MIT'), 'linked');
    symlinkSync(join(workspace, 'MIT'), join(workspace, 'ui/LICENCE'));

    expect(await copyTexts([], ['LICENSE'])).toEqual(['LICENCE']);
    expect(readFileSync(join(workspace, 'dist/LICENCE'), 'utf-8')).toBe('linked');
  });
});
