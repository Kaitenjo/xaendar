import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import { checkProjectVersion } from './project-version.utils';

vi.mock('../../commands/new/structure/structure', () => ({ readCliVersion: () => '1.6.0' }));

/** Temporary project. */
let dir: string;
let error: MockInstance;

function write(files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}

/**
 * The files of `@xaendar/core` installed in the project.
 */
const installed = (version: string) => ({
  'node_modules/@xaendar/core/package.json': JSON.stringify({ name: '@xaendar/core', version, exports: './dist/core.js' }),
  'node_modules/@xaendar/core/dist/core.js': ''
});

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-project-version-')));
  error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit');
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('checkProjectVersion()', () => {
  it.each(['dependencies', 'devDependencies'])('lets a project with the version of the CLI go on, @xaendar/core among its %s', field => {
    write({ 'package.json': JSON.stringify({ [field]: { '@xaendar/core': '^1.5.0' } }), ...installed('1.6.0') });

    checkProjectVersion(dir);

    expect(error).not.toHaveBeenCalled();
  });

  it('leaves alone a project without package.json, or not naming @xaendar/core', () => {
    checkProjectVersion(dir);
    write({ 'package.json': '{ "name": "shop" }' });
    checkProjectVersion(dir);

    expect(error).not.toHaveBeenCalled();
  });

  it('exits when the packages are not installed, naming the package manager of the project', () => {
    write({ 'package.json': '{ "dependencies": { "@xaendar/core": "1.5.2" } }', 'pnpm-lock.yaml': '' });

    expect(() => checkProjectVersion(dir)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith(`✖  The packages of the project are not installed: run pnpm install in ${dir}, then the command again.`);
    expect(process.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('exits when the project has another version, naming both', () => {
    write({ 'package.json': '{ "dependencies": { "@xaendar/core": "^1.5.0" } }', ...installed('1.5.2') });

    expect(() => checkProjectVersion(dir)).toThrow('process.exit');
    expect(error).toHaveBeenCalledExactlyOnceWith("✖  This is xd 1.6.0, and the project has the version 1.5.2 of the packages of Xaendar, which work only with each other's same version: run the command with npx @xaendar/cli@1.5.2, or update the project first with npx @xaendar/cli@latest update.");
    expect(process.exit).toHaveBeenCalledExactlyOnceWith(1);
  });
});
