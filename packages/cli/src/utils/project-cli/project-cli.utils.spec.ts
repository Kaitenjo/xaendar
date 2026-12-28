import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { findProjectCli } from './project-cli.utils';

let root: string;

/**
 * Installs a CLI in a folder.
 */
const install = (folder: string): string => {
  const dir = join(root, folder, 'node_modules/@xaendar/cli');
  mkdirSync(join(dir, 'dist'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: '@xaendar/cli', type: 'module', exports: { '.': { import: './dist/cli.js', require: './dist/cli.js' } } }));
  writeFileSync(join(dir, 'dist/cli.js'), '');
  return join(dir, 'dist/cli.js');
};

/**
 * Finds the CLI of the project of a folder, as when the command runs in it.
 */
const findFrom = (dir: string, current: string): string | undefined => {
  vi.spyOn(process, 'cwd').mockReturnValue(dir);
  return findProjectCli(current);
};

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-project-cli-')));
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(root, { recursive: true, force: true });
});

describe('findProjectCli()', () => {
  it('finds the CLI of the project from any of its folders', () => {
    const global = install('global');
    const local = install('project');
    mkdirSync(join(root, 'project/src/app'), { recursive: true });

    expect(findFrom(join(root, 'project'), global)).toBe(local);
    expect(findFrom(join(root, 'project/src/app'), global)).toBe(local);
  });

  it('finds none when the CLI running is the one of the project, reached through a link too', () => {
    const local = install('project');
    symlinkSync(join(root, 'project'), join(root, 'linked'), 'junction');

    expect(findFrom(join(root, 'project'), local)).toBeUndefined();
    expect(findFrom(join(root, 'linked'), local)).toBeUndefined();
  });

  it('finds none where no CLI is installed', () => {
    expect(findFrom(root, install('global'))).toBeUndefined();
  });
});
