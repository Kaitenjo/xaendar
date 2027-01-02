import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { toPosixPath } from '../path/path.utils';
import { findCompilerExtensionsProject, listBuildFolders, listTokenFiles, readCompilerExtensions, readCustomElements, readSecurity, readSsr, readStrictEvents, readTokens } from './xaendar-config.utils';

let root: string;
let counter = 0;

beforeAll(() => {
  root = toPosixPath(mkdtempSync(join(tmpdir(), 'xaendar-config-')));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

const freshDir = (): string => {
  const dir = `${root}/case-${counter++}`;
  mkdirSync(dir, { recursive: true });
  return dir;
};

describe('readSsr()', () => {
  it('returns undefined when no xaendar.json is found, or it cannot be parsed', () => {
    const malformed = freshDir();
    writeFileSync(join(malformed, 'xaendar.json'), '{');

    expect(readSsr(freshDir())).toBeUndefined();
    expect(readSsr(malformed)).toBeUndefined();
  });

  it('tells whether the nearest xaendar.json declares the rendering on the server', () => {
    const server = freshDir();
    writeFileSync(join(server, 'xaendar.json'), JSON.stringify({ ssr: { entry: 'src/entry-server' } }));
    const browser = freshDir();
    writeFileSync(join(browser, 'xaendar.json'), JSON.stringify({ customElements: [] }));

    expect(readSsr(server)).toBe(true);
    expect(readSsr(browser)).toBe(false);
  });
});

describe('the libraries of a workspace', () => {
  /**
   * Creates a workspace rendering on the server with patterns of its own, and two libraries: `ui`, rendering only in the
   * browser, and `charts`, rendering on the server, with patterns of its own.
   */
  const workspace = (): string => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({
      customElements: ['app-*'],
      ssr: { entry: 'src/entry-server' },
      libs: { '@acme/ui': { root: 'libraries/ui' }, charts: { root: 'libraries/charts', ssr: true, customElements: ['sl-*'] } }
    }));
    mkdirSync(join(dir, 'libraries', 'ui', 'src', 'card'), { recursive: true });
    mkdirSync(join(dir, 'libraries', 'charts', 'src'), { recursive: true });
    mkdirSync(join(dir, 'libraries', 'ui-kit'), { recursive: true });
    mkdirSync(join(dir, 'src'), { recursive: true });
    return dir;
  };

  it('reads the options of the library holding a directory, the ones of the project anywhere else', () => {
    const dir = workspace();

    expect(readSsr(join(dir, 'libraries', 'ui', 'src', 'card'))).toBe(false);
    expect(readCustomElements(join(dir, 'libraries', 'ui', 'src', 'card'))).toBeUndefined();
    expect(readSsr(join(dir, 'libraries', 'charts', 'src'))).toBe(true);
    expect(readCustomElements(join(dir, 'libraries', 'charts'))).toEqual(['sl-*']);
    expect(readSsr(join(dir, 'src'))).toBe(true);
    expect(readCustomElements(join(dir, 'libraries', 'ui-kit'))).toEqual(['app-*']);
  });

  it('reads no library from libraries still being written, which hold no folder yet, the options of the project applying', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({
      customElements: ['app-*'],
      strictEvents: false,
      security: { urls: 'warn' },
      ssr: { entry: 'src/entry-server' },
      libs: { a: {}, b: null, c: { root: 5 } }
    }));
    const unwritten = freshDir();
    writeFileSync(join(unwritten, 'xaendar.json'), JSON.stringify({ customElements: ['app-*'], libs: 'ui' }));

    expect(readSsr(dir)).toBe(true);
    expect(readCustomElements(dir)).toEqual(['app-*']);
    expect(readStrictEvents(dir)).toBe(false);
    expect(readSecurity(dir)).toEqual({ urls: 'warn' });
    expect(readCustomElements(unwritten)).toEqual(['app-*']);
  });
});

describe('readCustomElements()', () => {
  it('returns undefined when no xaendar.json is found', () => {
    expect(readCustomElements(freshDir())).toBeUndefined();
  });

  it('reads the patterns from the nearest xaendar.json, walking up parent directories', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({ customElements: ['sl-*', 'md-button'] }));
    const nested = join(dir, 'src', 'app');
    mkdirSync(nested, { recursive: true });

    expect(readCustomElements(nested)).toEqual(['sl-*', 'md-button']);
  });

  it('reads the first thousand patterns alone, which a hostile project could write without end', () => {
    const dir = freshDir();
    const customElements = Array.from({ length: 1500 }, (_, index) => `x${index}-*`);
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({ customElements }));

    expect(readCustomElements(dir)).toEqual(customElements.slice(0, 1000));
  });

  it('returns undefined when the customElements of the xaendar.json are not a list', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({ customElements: 'sl-*' }));

    expect(readCustomElements(dir)).toBeUndefined();
  });

  it('returns undefined when the xaendar.json has no customElements field or cannot be parsed', () => {
    const withoutField = freshDir();
    writeFileSync(join(withoutField, 'xaendar.json'), JSON.stringify({ generate: {} }));
    const malformed = freshDir();
    writeFileSync(join(malformed, 'xaendar.json'), '{');

    expect(readCustomElements(withoutField)).toBeUndefined();
    expect(readCustomElements(malformed)).toBeUndefined();
  });
});

describe('readSecurity()', () => {
  it('reads the options of the nearest xaendar.json, undefined without a readable file or the field', () => {
    const malformed = freshDir();
    writeFileSync(join(malformed, 'xaendar.json'), '{');
    const loose = freshDir();
    writeFileSync(join(loose, 'xaendar.json'), JSON.stringify({ security: { rejectUnsafeBindings: false } }));
    const withoutField = freshDir();
    writeFileSync(join(withoutField, 'xaendar.json'), JSON.stringify({}));

    expect(readSecurity(freshDir())).toBeUndefined();
    expect(readSecurity(malformed)).toBeUndefined();
    expect(readSecurity(withoutField)).toBeUndefined();
    expect(readSecurity(loose)).toEqual({ rejectUnsafeBindings: false });
  });

  it('reads none in a library, whose templates are checked with the defaults whatever the project allows', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({
      security: { urls: 'warn', rejectUnsafeBindings: false },
      libs: { ui: { root: 'libraries/ui' } }
    }));
    mkdirSync(join(dir, 'libraries', 'ui'), { recursive: true });
    mkdirSync(join(dir, 'src'), { recursive: true });

    expect(readSecurity(join(dir, 'libraries', 'ui'))).toBeUndefined();
    expect(readSecurity(join(dir, 'src'))).toEqual({ urls: 'warn', rejectUnsafeBindings: false });
  });
});

describe('readStrictEvents()', () => {
  it('is true unless the nearest xaendar.json sets strictEvents to false, also without a readable file', () => {
    const malformed = freshDir();
    writeFileSync(join(malformed, 'xaendar.json'), '{');
    const loose = freshDir();
    writeFileSync(join(loose, 'xaendar.json'), JSON.stringify({ strictEvents: false }));

    expect(readStrictEvents(freshDir())).toBe(true);
    expect(readStrictEvents(malformed)).toBe(true);
    expect(readStrictEvents(loose)).toBe(false);
  });

  it('reads the option of a library, the one of the project when the library does not declare it', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({
      strictEvents: false,
      libs: { ui: { root: 'libraries/ui' }, charts: { root: 'libraries/charts', strictEvents: true } }
    }));
    mkdirSync(join(dir, 'libraries', 'ui'), { recursive: true });
    mkdirSync(join(dir, 'libraries', 'charts'), { recursive: true });

    expect(readStrictEvents(join(dir, 'libraries', 'ui'))).toBe(false);
    expect(readStrictEvents(join(dir, 'libraries', 'charts'))).toBe(true);
  });
});

describe('listTokenFiles()', () => {
  it('reads the stylesheet a library of the workspace publishes from its sources, and knows the ones of every library', () => {
    const libs = { '@acme/ui': { root: './libraries/ui', tokens: ['src/base.css', 'src/dark.css'] }, '@acme/charts': { root: 'libraries/charts', tokens: ['tokens.scss'] }, '@acme/none': { root: 'libraries/none' } };

    expect(listTokenFiles({ tokens: ['@other/kit/tokens.css', '@acme/ui/tokens.css', 'src/tokens.css'], libs })).toEqual({
      linked: ['@other/kit/tokens.css', 'libraries/ui/src/base.css', 'libraries/ui/src/dark.css', 'src/tokens.css'],
      known: ['@other/kit/tokens.css', 'libraries/ui/src/base.css', 'libraries/ui/src/dark.css', 'src/tokens.css', 'libraries/charts/tokens.scss']
    });
  });

  it('leaves out what is not written yet', () => {
    expect(listTokenFiles({ libs: { a: null, b: { tokens: ['a.css'] }, c: { root: 'c', tokens: 'a.css' } } as never })).toEqual({ linked: [], known: [] });
  });
});

describe('listBuildFolders()', () => {
  it('lists the folders xaendar.json gives the builds, leaving out what is not written yet', () => {
    expect(listBuildFolders({ ssr: { outDir: 'server-out' }, libs: { ui: { root: 'libraries/ui', outDir: 'packages-out/ui' }, charts: { root: 'libraries/charts' } } })).toEqual(['server-out', 'packages-out/ui']);
    expect(listBuildFolders({})).toEqual([]);
    expect(listBuildFolders({ ssr: true, libs: { a: null, b: { outDir: 1 } } } as never)).toEqual([]);
  });
});

describe('readTokens()', () => {
  it('reads the list of the nearest xaendar.json with its folder, for the libraries of a workspace too', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({ tokens: ['src/tokens.css'], libs: { ui: { root: 'libraries/ui', outDir: 'packages-out/ui', tokens: ['src/ui.css'] } } }));
    mkdirSync(join(dir, 'libraries', 'ui'), { recursive: true });

    expect(readTokens(join(dir, 'libraries', 'ui'))).toEqual({ tokens: ['src/tokens.css', 'libraries/ui/src/ui.css'], dir, folders: ['libraries/ui'], exclude: ['packages-out/ui'] });
  });

  it('gives the folders of the libraries in the project, never one out of it, which could be the whole disk', () => {
    const dir = freshDir();
    mkdirSync(join(dir, 'build', 'a'), { recursive: true });
    symlinkSync(freshDir(), join(dir, 'link'));
    const roots = ['./build/a', 'build', '.', 'build/../..', freshDir(), 'link', 'none'];
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({ tokens: ['src/tokens.css'], libs: { ...roots.map(root => ({ root })), e: null, f: {} } }));

    expect(readTokens(dir)?.folders).toEqual(['./build/a', 'build', '.']);
  });

  it.each([{}, { tokens: [] }, { tokens: 'src/tokens.css' }, { tokens: [1] }])('returns undefined for %j', config => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify(config));

    expect(readTokens(dir)).toBeUndefined();
    expect(readTokens(freshDir())).toBeUndefined();
  });
});

describe('readCompilerExtensions()', () => {
  it('reads the list of the nearest xaendar.json with the folder of the file, walking up parent directories, and loads nothing', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({ compilerExtensions: ['@acme/i18n', './tools/extension.js'] }));
    const nested = join(dir, 'src', 'app');
    mkdirSync(nested, { recursive: true });

    expect(readCompilerExtensions(nested)).toEqual({ compilerExtensions: ['@acme/i18n', './tools/extension.js'], configDir: dir });
  });

  it('reads the list of a workspace for its libraries too', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({ compilerExtensions: ['@acme/i18n'], libs: { ui: { root: 'libraries/ui' } } }));
    mkdirSync(join(dir, 'libraries', 'ui'), { recursive: true });

    expect(readCompilerExtensions(join(dir, 'libraries', 'ui'))).toEqual({ compilerExtensions: ['@acme/i18n'], configDir: dir });
  });

  it('returns undefined without a readable file, without the field, or when it is not a list of strings', () => {
    const malformed = freshDir();
    writeFileSync(join(malformed, 'xaendar.json'), '{');
    const withoutField = freshDir();
    writeFileSync(join(withoutField, 'xaendar.json'), JSON.stringify({ ssr: {} }));
    const notStrings = freshDir();
    writeFileSync(join(notStrings, 'xaendar.json'), JSON.stringify({ compilerExtensions: ['@acme/i18n', 3] }));
    const notList = freshDir();
    writeFileSync(join(notList, 'xaendar.json'), JSON.stringify({ compilerExtensions: '@acme/i18n' }));

    expect(readCompilerExtensions(freshDir())).toBeUndefined();
    expect(readCompilerExtensions(malformed)).toBeUndefined();
    expect(readCompilerExtensions(withoutField)).toBeUndefined();
    expect(readCompilerExtensions(notStrings)).toBeUndefined();
    expect(readCompilerExtensions(notList)).toBeUndefined();
  });
});

describe('findCompilerExtensionsProject()', () => {
  it('finds the folder of the nearest package.json, with the list of the nearest xaendar.json', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({ compilerExtensions: ['./tools/extension.js'] }));
    const app = `${dir}/apps/web`;
    mkdirSync(join(app, 'src'), { recursive: true });
    writeFileSync(join(app, 'package.json'), '{}');

    expect(findCompilerExtensionsProject(join(app, 'src'))).toEqual({ projectDir: app, options: { compilerExtensions: ['./tools/extension.js'], configDir: dir } });
  });

  it('gives no list to a project whose xaendar.json lists none', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'package.json'), '{}');
    writeFileSync(join(dir, 'xaendar.json'), '{}');

    expect(findCompilerExtensionsProject(dir)).toEqual({ projectDir: dir, options: {} });
  });

  it('falls back on the folder of the xaendar.json without a package.json, and finds none without either', () => {
    const dir = freshDir();
    writeFileSync(join(dir, 'xaendar.json'), JSON.stringify({ compilerExtensions: ['@acme/i18n'] }));
    mkdirSync(join(dir, 'src'));

    expect(findCompilerExtensionsProject(join(dir, 'src'))).toEqual({ projectDir: dir, options: { compilerExtensions: ['@acme/i18n'], configDir: dir } });
    expect(findCompilerExtensionsProject(freshDir())).toBeUndefined();
  });
});
