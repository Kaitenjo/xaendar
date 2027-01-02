import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import type { ResolveFnOutput, ResolveHookContext } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createExtensionResolver } from './extension-resolver.utils';

/**
 * Where an extension imports its modules from.
 */
const CONTEXT: ResolveHookContext = { conditions: ['node', 'import'], importAttributes: {}, parentURL: 'file:///work/shout/compiler.js' };

const versionUrl = (url: string, mtimeMs: number): string => `${url}?v=${mtimeMs}`;

/**
 * The folder of the module the specs find, and its URL.
 */
let root: string;
let url: string;

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-extension-resolver-'));
  const file = join(root, 'module.mjs');
  writeFileSync(file, '');
  utimesSync(file, 12, 12);
  url = pathToFileURL(file).href;
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('createExtensionResolver()', () => {
  it('gives the running compiler whatever the package of the extension reaches, and its own one when that cannot be found', () => {
    const resolve = createExtensionResolver('file:///work/app/compiler.js', root, versionUrl);
    const own: ResolveFnOutput = { url: 'file:///work/shout/node_modules/found.js' };
    const running: ResolveFnOutput = { url: 'file:///work/app/node_modules/@xaendar/compiler/extension.js' };
    const both = vi.fn((_: string, { parentURL }: Partial<ResolveHookContext> = {}): ResolveFnOutput => parentURL === CONTEXT.parentURL ? own : running);

    for (const specifier of ['@xaendar/compiler/extension', '@xaendar/compiler']) {
      expect(resolve(specifier, CONTEXT, both)).toBe(running);
      expect(both).toHaveBeenLastCalledWith(specifier, { ...CONTEXT, parentURL: 'file:///work/app/compiler.js' });
    }

    for (const specifier of ['@acme/undeclared', '@xaendar/compiler-tools', 'magic-string']) {
      expect(resolve(specifier, CONTEXT, both)).toBe(own);
    }

    const ownOnly = (specifier: string, { parentURL }: Partial<ResolveHookContext> = {}): ResolveFnOutput => {
      if (parentURL !== CONTEXT.parentURL) {
        throw new Error(`Cannot find package ${specifier}`);
      }

      return own;
    };
    expect(resolve('@xaendar/compiler/extension', CONTEXT, ownOnly)).toBe(own);
  });

  it('gives the ES modules the time they were modified at in the language server', () => {
    const resolve = createExtensionResolver(undefined, root, versionUrl);

    expect(resolve('./module.mjs', CONTEXT, () => ({ url, format: 'module' }))).toEqual({ url: `${url}?v=12000`, format: 'module' });
  });

  it('gives it to the modules of an extension out of the bundle too, not to the running compiler nor to what it imports', () => {
    const resolve = createExtensionResolver('file:///work/app/compiler.js', root, versionUrl);
    const found: ResolveFnOutput = { url, format: 'module' };
    const extension = { ...CONTEXT, parentURL: `${CONTEXT.parentURL}?v=1` };

    expect(resolve('./module.mjs', extension, () => found)).toEqual({ url: `${url}?v=12000`, format: 'module' });
    expect(resolve('@xaendar/compiler/extension', extension, () => found)).toBe(found);
    expect(resolve('./module.mjs', CONTEXT, () => found)).toBe(found);
    expect(resolve('./module.mjs', { ...CONTEXT, parentURL: undefined }, () => found)).toBe(found);
  });

  it('leaves the others under their URL', () => {
    const resolve = createExtensionResolver(undefined, root, versionUrl);
    const kept: ResolveFnOutput[] = [{ url: 'node:fs', format: 'builtin' }, { url, format: 'commonjs' }, { url: `${url}?v=1`, format: 'module' }];

    for (const found of kept) {
      expect(resolve('kept', CONTEXT, () => found)).toBe(found);
    }

    const found: ResolveFnOutput = { url, format: 'module' };
    expect(resolve('./module.mjs', { ...CONTEXT, conditions: ['node', 'require'] }, () => found)).toBe(found);
  });
});
