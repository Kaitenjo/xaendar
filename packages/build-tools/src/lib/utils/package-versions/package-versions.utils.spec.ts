import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import packageJson from '../../../../package.json' with { type: 'json' };
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import { assertPackageVersions } from './package-versions.utils';

/**
 * The version of the compiler.
 */
const { version } = packageJson;

describe('assertPackageVersions()', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'xaendar-versions-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true });
  });

  /**
   * Writes the `package.json` of the project, or of a library of its workspace, depending on some packages.
   */
  const project = (names: readonly string[], folder = '.'): void => {
    mkdirSync(join(dir, folder), { recursive: true });
    writeFileSync(join(dir, folder, 'package.json'), JSON.stringify({ dependencies: Object.fromEntries(names.map(name => [name, '*'])) }));
  };

  /**
   * Installs a package in the project.
   */
  const install = (name: string, content: object): void => {
    mkdirSync(join(dir, 'node_modules', name), { recursive: true });
    writeFileSync(join(dir, 'node_modules', name, 'package.json'), JSON.stringify(content));
  };

  it('accepts the packages at the version of the compiler, and a project holding none', () => {
    expect(() => assertPackageVersions(dir)).not.toThrow();
    project(['@xaendar/core', '@xaendar/di', '@xaendar/http']);
    install('@xaendar/core', { version });
    // One read from its sources may declare no version
    install('@xaendar/di', {});
    expect(() => assertPackageVersions(dir)).not.toThrow();
  });

  it('fails for the ones at another version, a patch included, telling how to update them together', () => {
    project(['@xaendar/core', '@xaendar/di', '@xaendar/router']);
    install('@xaendar/core', { version });
    install('@xaendar/router', { version: `${version}1` });
    install('@xaendar/di', { version: '0.9.0' });

    expect(() => assertPackageVersions(dir)).toThrow(XaendarPluginError);
    expect(() => assertPackageVersions(dir)).toThrow(`The packages of Xaendar must all have the same version: the compiler is ${version}, the project has @xaendar/di 0.9.0, @xaendar/router ${version}1. Update them together with \`npx @xaendar/cli@latest update\``);
  });

  it('fails for the ones only a library of the project needs, installed beside it', () => {
    project(['@acme/ui']);
    install('@acme/ui', { version: '1.0.0', peerDependencies: { '@xaendar/http': '^0.9.0' } });
    install('@xaendar/http', { version, peerDependencies: { '@xaendar/di': version } });
    install('@xaendar/di', { version: '0.9.0' });

    expect(() => assertPackageVersions(dir)).toThrow('the project has @xaendar/di 0.9.0.');
  });

  it('leaves alone the packages working with any version, and the ones of another application of the workspace', () => {
    project(['@xaendar/core', '@xaendar/pwa']);
    install('@xaendar/core', { version, dependencies: { '@xaendar/common': version } });
    install('@xaendar/pwa', { version: '0.9.0' });
    install('@xaendar/common', { version: '0.9.0' });
    install('@xaendar/di', { version: '0.9.0' });

    expect(() => assertPackageVersions(dir)).not.toThrow();
  });

  it('finds the packages installed at the root of a workspace', () => {
    project(['@xaendar/core'], 'libraries/ui');
    install('@xaendar/core', { version: '0.9.0' });
    expect(() => assertPackageVersions(join(dir, 'libraries/ui'))).toThrow('the project has @xaendar/core 0.9.0');
  });
});
