import type { PluginContext } from 'rolldown';
import { describe, expect, it, vi } from 'vitest';
import { createResolveIdHook } from './resolve-id';

describe('createResolveIdHook()', () => {
  const resolve = vi.fn(async (source: string, importer?: string) => ({ id: `${importer}:${source}` }));
  const resolveId = (source: string, importer?: string, i18nRuntime?: object) => createResolveIdHook({ i18nRuntime, root: '/src' } as Parameters<typeof createResolveIdHook>[0]).call({ resolve, error: (message: string) => { throw new Error(message); } } as unknown as PluginContext, source, importer, {} as never);

  it('resolves a template module specifier to a virtual module id', () => {
    expect(resolveId('virtual:xaendar-template:/foo.html?signals=&chunk=/foo.js')).toBe('\0virtual:xaendar-template:/foo.html?signals=&chunk=/foo.js');
  });

  it('resolves a style module specifier to a virtual module id', () => {
    expect(resolveId('virtual:xaendar-style?path=%2Ffoo.css&lang.js')).toBe('\0virtual:xaendar-style?path=%2Ffoo.css&lang.js');
  });

  it('resolves the module the pages of the dev server load first, asked for by its URL', () => {
    expect(resolveId('virtual:xaendar-reload')).toBe('\0virtual:xaendar-reload');
    expect(resolveId('\0virtual:xaendar-reload')).toBe('\0virtual:xaendar-reload');
  });

  it('resolves the module starting the devtools, and their package from this one, which depends on it', async () => {
    expect(resolveId('virtual:xaendar-devtools')).toBe('\0virtual:xaendar-devtools');
    expect(resolveId('\0virtual:xaendar-devtools')).toBe('\0virtual:xaendar-devtools');
    expect(await resolveId('@xaendar/devtools', '\0virtual:xaendar-devtools')).toEqual({ id: expect.stringMatching(/resolve-id\.ts:@xaendar\/devtools$/) });
    expect(resolveId('@xaendar/core/devtools', '\0virtual:xaendar-devtools')).toBeNull();
    expect(resolveId('@xaendar/devtools', '/src/main.ts')).toBeNull();
  });

  it('resolves what a template module imports as imported by the template', async () => {
    expect(await resolveId('@acme/format', '\0virtual:xaendar-template:/src/foo.html?signals=&chunk=/foo.js')).toEqual({ id: '/src/foo.html:@acme/format' });
    // The ids of a build hold the path from the root
    expect(await resolveId('@acme/format', '\0virtual:xaendar-template:../lib/foo.html?signals=&chunk=/foo.js')).toEqual({ id: '/lib/foo.html:@acme/format' });
    expect(resolve).toHaveBeenCalledWith('@acme/format', '/src/foo.html', { skipSelf: true });
  });

  it('resolves the locales of an application holding them all, and the catalog of one', () => {
    expect(resolveId('virtual:xaendar-i18n', '/src/bootstrap.ts', {})).toBe('\0virtual:xaendar-i18n');
    expect(resolveId('virtual:xaendar-i18n/messages-it', '\0virtual:xaendar-i18n', {})).toBe('\0virtual:xaendar-i18n/messages-it');
  });

  it('fails for the locales in any other project, telling how to hold them', () => {
    expect(() => resolveId('virtual:xaendar-i18n', '/src/bootstrap.ts')).toThrow('virtual:xaendar-i18n, which /src/bootstrap.ts imports, holds the languages of a project speaking them all in one build: write "mode": "runtime" in the i18n section of its xaendar.json');
    expect(() => resolveId('virtual:xaendar-i18n')).toThrow('which the application imports');
  });

  it('ignores every other specifier', () => {
    expect(resolveId('./foo.xd.component')).toBeNull();
    expect(resolveId('@acme/format', '/src/foo.xd.component.ts')).toBeNull();
  });
});
