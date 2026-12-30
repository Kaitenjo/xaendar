import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TYPESCRIPT_MODULE } from './build-claude-plugin-server.ts';

/**
 * The folder holding the project and the server, removed after each test.
 */
let root: string;

beforeEach(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-plugin-')));
  mkdirSync(join(root, 'workspace/app'), { recursive: true });
});

afterEach(() => rmSync(root, { recursive: true, force: true }));

/**
 * Installs a package.
 *
 * @param folder - Its folder, from the root.
 * @param code - The code of its module.
 */
function install(folder: string, code = ''): void {
  mkdirSync(join(root, folder), { recursive: true });
  writeFileSync(join(root, folder, 'package.json'), JSON.stringify({ exports: { '.': './index.js', './package.json': './package.json' } }));
  writeFileSync(join(root, folder, 'index.js'), code);
}

/**
 * Installs TypeScript: from the version 7 its package exports no API, but the version.
 *
 * @param folder - The folder whose `node_modules` receives it, from the root.
 * @param version - Its version.
 */
function installTypeScript(folder: string, version: string): void {
  install(`${folder}/node_modules/typescript`, `exports.version = '${version}';${version.startsWith('7.') ? '' : ' exports.createSourceFile = () => {};'}`);
}

/**
 * Loads the module standing for TypeScript in the server, for the project `workspace/app`, without the packages the machine shares through
 * `NODE_PATH`, one of which may be TypeScript.
 *
 * @returns The version of the TypeScript loaded, or the message of the error.
 */
function loadTypeScript(): string {
  const file = join(root, 'server.cjs');
  writeFileSync(file, `try {\n${TYPESCRIPT_MODULE}\n  console.log(module.exports.version);\n} catch (error) {\n  console.log(error.message);\n}\n`);
  return spawnSync(process.execPath, [file], { cwd: root, encoding: 'utf-8', env: { ...process.env, NODE_PATH: '', XAENDAR_PROJECT_DIR: join(root, 'workspace/app') } }).stdout.trim();
}

describe('the TypeScript of the server of the Claude plugin', () => {
  it('is the one of the project, or of the workspace hoisting it', () => {
    installTypeScript('workspace', '6.0.1');
    install('workspace/node_modules/@xaendar/compiler');
    installTypeScript('workspace/node_modules/@xaendar/compiler', '6.0.3');

    expect(loadTypeScript()).toBe('6.0.1');
  });

  it('is the one of @xaendar/compiler in a project on TypeScript 7', () => {
    installTypeScript('workspace/app', '7.1.2');
    install('workspace/node_modules/@xaendar/compiler');
    installTypeScript('workspace/node_modules/@xaendar/compiler', '6.0.3');

    expect(loadTypeScript()).toBe('6.0.3');
  });

  it.each(['cli', 'build-tools'])('is the one of the compiler of @xaendar/%s in the store of pnpm, in a project declaring that package alone', name => {
    const store = 'workspace/app/node_modules/.pnpm';
    install(`${store}/${name}/node_modules/@xaendar/${name}`);
    install(`${store}/compiler/node_modules/@xaendar/compiler`);
    installTypeScript(`${store}/compiler`, '6.0.3');
    const link = (from: string, to: string): void => {
      mkdirSync(dirname(join(root, from)), { recursive: true });
      symlinkSync(join(root, to), join(root, from), 'junction');
    };
    link(`workspace/app/node_modules/@xaendar/${name}`, `${store}/${name}/node_modules/@xaendar/${name}`);
    link(`${store}/${name}/node_modules/@xaendar/compiler`, `${store}/compiler/node_modules/@xaendar/compiler`);

    expect(loadTypeScript()).toBe('6.0.3');
  });

  it('asks for TypeScript 6 when there is none, or the 7 alone', () => {
    const message = `Xaendar: no TypeScript 6 can be found from ${join(root, 'workspace/app')}: install typescript@6 in the project, whose template checks TypeScript 7 cannot run. In a project of yarn without node_modules (PnP), set nodeLinker: node-modules in .yarnrc.yml.`;

    expect(loadTypeScript()).toBe(message);
    installTypeScript('workspace/app', '7.1.2');
    install('workspace/node_modules/@xaendar/compiler');
    expect(loadTypeScript()).toBe(message);
  });
});
