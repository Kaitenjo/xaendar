import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findCompilerHost } from './compiler-host.utils';

/**
 * The folder of the project.
 */
let project: string;

/**
 * Installs a package in the project.
 *
 * @param name - Its name.
 * @returns The URL of its `package.json`.
 */
function install(name: string): string {
  const folder = join(project, 'node_modules', name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ name }));
  return pathToFileURL(join(folder, 'package.json')).href;
}

beforeEach(() => {
  project = realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-compiler-host-')));
});

afterEach(() => {
  rmSync(project, { recursive: true, force: true });
});

describe('findCompilerHost()', () => {
  it('is the running compiler, whatever the project has', () => {
    install('@xaendar/cli');

    expect(findCompilerHost('file:///compiler/index.js', project)).toBe('file:///compiler/index.js');
  });

  it('is the CLI of the project, else its build tools, in a bundle', () => {
    expect(findCompilerHost(undefined, project)).toBeUndefined();

    const buildTools = install('@xaendar/build-tools');
    expect(findCompilerHost(undefined, project)).toBe(buildTools);

    const cli = install('@xaendar/cli');
    expect(findCompilerHost(undefined, project)).toBe(cli);
  });
});
