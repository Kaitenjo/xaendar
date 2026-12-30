import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LibraryBuild } from '../../types/library-build.type';
import type { LibraryPackageJson } from '../../types/library-package-json.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { resolveWorkspaceRanges } from './library-ranges.utils';

/**
 * The workspace: a package linked in its `node_modules`, one without a version, and the build of a library.
 */
let workspace: string;

/**
 * The library, depending on another one of the workspace.
 */
let library: LibraryBuild;

beforeAll(() => {
  workspace = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-library-ranges-'))));
  const files: Record<string, object> = {
    'ui/package.json': { name: '@acme/ui' },
    'ui/node_modules/@acme/format/package.json': { name: '@acme/format', version: '2.3.0' },
    'ui/node_modules/numbers/package.json': { name: '@acme/numbers', version: '3.1.0' },
    'node_modules/unversioned/package.json': { name: 'unversioned' },
    'node_modules/unnamed/package.json': { version: '1.0.0' },
    'node_modules/@acme/kit/package.json': { name: '@acme/kit', version: '0.0.1' },
    'dist/kit/package.json': { name: '@acme/kit', version: '1.4.0' }
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${workspace}/${path}`), { recursive: true });
    writeFileSync(`${workspace}/${path}`, JSON.stringify(content));
  }

  library = { name: '@acme/ui', root: `${workspace}/ui`, entry: `${workspace}/ui/src/public-api.ts`, ssr: false, customElements: [], dependencies: { '@acme/kit': `${workspace}/dist/kit` } };
});

afterAll(() => {
  rmSync(workspace, { recursive: true, force: true });
});

describe('resolveWorkspaceRanges()', () => {
  it.each([
    ['workspace:^', '^2.3.0'],
    ['workspace:~', '~2.3.0'],
    ['workspace:>=', '>=2.3.0'],
    ['workspace:*', '2.3.0'],
    ['workspace:', '2.3.0'],
    ['workspace:../format', '2.3.0'],
    ['workspace:../packages/@acme/format', '2.3.0'],
    ['workspace:^2.1.0', '^2.1.0'],
    ['workspace:>=2 <4', '>=2 <4'],
    ['^2.0.0', '^2.0.0']
  ])('writes the range %s of a package of the workspace as %s, in every field the applications install', (range, expected) => {
    const packageJson: LibraryPackageJson = { dependencies: { '@acme/format': range }, peerDependencies: { '@acme/format': range }, optionalDependencies: { '@acme/format': range } };

    expect(resolveWorkspaceRanges(packageJson, library)).toEqual([]);
    expect(packageJson).toEqual({ dependencies: { '@acme/format': expected }, peerDependencies: { '@acme/format': expected }, optionalDependencies: { '@acme/format': expected } });
  });

  it.each([
    ['workspace:@acme/numbers@^', 'npm:@acme/numbers@^3.1.0'],
    ['workspace:@acme/numbers@~3.0.0', 'npm:@acme/numbers@~3.0.0'],
    ['workspace:digits@1.x', 'npm:digits@1.x'],
    ['workspace:../numbers', 'npm:@acme/numbers@3.1.0']
  ])('writes the range %s of a package the library calls by another name as %s', (range, expected) => {
    const packageJson: LibraryPackageJson = { dependencies: { numbers: range } };

    expect(resolveWorkspaceRanges(packageJson, library)).toEqual([]);
    expect(packageJson).toEqual({ dependencies: { numbers: expected } });
  });

  it('reads the version of a library of the workspace from its build, leaving the package.json of the library as it is', () => {
    const dependencies = { '@acme/kit': 'workspace:^' };
    const packageJson: LibraryPackageJson = { dependencies };

    expect(resolveWorkspaceRanges(packageJson, library)).toEqual([]);
    expect(packageJson).toEqual({ dependencies: { '@acme/kit': '^1.4.0' } });
    expect(dependencies).toEqual({ '@acme/kit': 'workspace:^' });
  });

  it('reads the version of a package from node_modules when the library depends on no other one of the workspace', () => {
    const packageJson: LibraryPackageJson = { dependencies: { '@acme/kit': 'workspace:~' } };

    expect(resolveWorkspaceRanges(packageJson, { ...library, dependencies: undefined })).toEqual([]);
    expect(packageJson).toEqual({ dependencies: { '@acme/kit': '~0.0.1' } });
  });

  it('gives the ranges only the workspace reads it cannot write: the ones of a catalog or of a folder, or of a package not found, without a name or a version, or asked in no way known', () => {
    const packageJson: LibraryPackageJson = {
      dependencies: { tslib: 'catalog:', lit: 'catalog:ui', missing: 'workspace:^', unversioned: 'workspace:*', unnamed: 'workspace:^' },
      peerDependencies: { '@acme/format': 'workspace:^ || ^1.0.0', '@acme/kit': '^1.0.0 || workspace:^' },
      optionalDependencies: { filed: 'file:../filed', linked: 'link:../linked', ported: 'portal:../ported', bare: '../bare' }
    };
    const before = structuredClone(packageJson);

    expect(resolveWorkspaceRanges(packageJson, library)).toEqual(['tslib@catalog:', 'lit@catalog:ui', 'missing@workspace:^', 'unversioned@workspace:*', 'unnamed@workspace:^', '@acme/format@workspace:^ || ^1.0.0', '@acme/kit@^1.0.0 || workspace:^', 'filed@file:../filed', 'linked@link:../linked', 'ported@portal:../ported', 'bare@../bare']);
    expect(packageJson).toEqual(before);
  });
});
