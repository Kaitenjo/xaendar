import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import Module, { type ResolveFnOutput, type ResolveHookContext } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { importExtensionModule } from './import-extension-module.utils';

/**
 * The folder of the module the specs import, out of the repository.
 */
let root: string;

const deregister = vi.fn();

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-extension-module-'));
  writeFileSync(join(root, 'tools.mjs'), 'export const loaded = {};\n');
});

beforeEach(() => {
  vi.spyOn(Module, 'registerHooks').mockReturnValue({ deregister });
});

afterEach(() => {
  vi.restoreAllMocks();
  deregister.mockClear();
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('importExtensionModule()', () => {
  it('imports a module under the time it was modified at, resolving its imports only meanwhile', async () => {
    const file = join(root, 'tools.mjs');
    const { loaded } = await importExtensionModule({ file, mtimeMs: 12 }, root);

    expect(loaded).toEqual({});
    expect(deregister).toHaveBeenCalledOnce();
    expect((await importExtensionModule({ file, mtimeMs: 12 }, root)).loaded).toBe(loaded);
    expect((await importExtensionModule({ file, mtimeMs: 13 }, root)).loaded).not.toBe(loaded);
  });

  it('imports it in a Node without the hooks of the resolution', async () => {
    Object.assign(Module, { registerHooks: undefined });

    expect(await importExtensionModule({ file: join(root, 'tools.mjs'), mtimeMs: 14 }, root)).toHaveProperty('loaded');
    expect(deregister).not.toHaveBeenCalled();
  });

  it('gives back the resolution of Node when the module cannot be imported', async () => {
    await expect(importExtensionModule({ file: join(root, 'missing.mjs'), mtimeMs: 1 }, root)).rejects.toThrow('missing.mjs');
    expect(deregister).toHaveBeenCalledOnce();
  });

  it('finds the compiler from its own package only when the one of the extension reaches none', async () => {
    await importExtensionModule({ file: join(root, 'tools.mjs'), mtimeMs: 13 }, root);
    const resolve = vi.mocked(Module.registerHooks).mock.calls[0][0].resolve!;
    const context: ResolveHookContext = { conditions: ['import'], importAttributes: {}, parentURL: 'file:///store/i18n/compiler.js' };
    const found: ResolveFnOutput = { url: 'file:///store/compiler/extension.js' };
    // As a package manager letting a package import only what it declares
    const strict = vi.fn((specifier: string, { parentURL }: Partial<ResolveHookContext> = {}): ResolveFnOutput => {
      if (parentURL === context.parentURL && specifier !== '@acme/declared') {
        throw new Error(`Cannot find package ${specifier}`);
      }

      return found;
    });

    expect(resolve('@acme/declared', context, strict)).toBe(found);
    expect(strict).toHaveBeenCalledOnce();
    for (const specifier of ['@xaendar/compiler/extension', '@xaendar/compiler']) {
      expect(resolve(specifier, context, strict)).toBe(found);
      expect(strict).toHaveBeenLastCalledWith(specifier, { ...context, parentURL: expect.stringContaining('/import-extension-module.utils') });
    }

    for (const specifier of ['@acme/undeclared', '@xaendar/compiler-tools', 'magic-string']) {
      expect(() => resolve(specifier, context, strict)).toThrow(`Cannot find package ${specifier}`);
    }
  });
});
