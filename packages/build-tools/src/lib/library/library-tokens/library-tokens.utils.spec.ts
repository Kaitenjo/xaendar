import type { ComponentOrDirectiveMetadata } from '@xaendar/compiler';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { XaendarPluginError } from '../../models/plugin-error/plugin-error.model';
import type { CustomElementsManifest } from '../../types/custom-elements-manifest/custom-elements-manifest.type';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryPackageJson } from '../../types/library-package-json.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { addTokensToElements, addTokensToPackageJson, readLibraryTokens } from './library-tokens.utils';

// The files of Windows, which no other system holds
vi.mock('node:fs', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return { ...fs, existsSync: vi.fn(fs.existsSync), readFileSync: vi.fn(fs.readFileSync) };
});

let root: string;

/**
 * Reads the tokens of a library made of the given files.
 *
 * @param files - The texts of the files, by path.
 * @param tokens - The stylesheets it lists, every one by default.
 * @returns The tokens.
 */
function read(files: Record<string, string>, tokens: readonly string[] = Object.keys(files)): ReturnType<typeof readLibraryTokens> {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }

  return readLibraryTokens({ name: '@acme/ui', root, entry: `${root}/src/public-api.ts`, ssr: false, customElements: [], tokens: tokens.map(token => `${root}/${token}`) });
}

beforeEach(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-library-tokens-'))));
});

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(root, { recursive: true, force: true });
});

describe('readLibraryTokens()', () => {
  it('puts the stylesheets together, with the ones they import and the comments, light-dark() kept', async () => {
    const { css, tokens } = (await read({
      'src/tokens.css': '@import "./gaps.css";\n:root {\n  color-scheme: light dark;\n  /* The actions */\n  --ui-accent: light-dark(blue, cyan);\n}\n',
      'src/gaps.css': ':root { --ui-gap: 4px }\n',
      'src/colors.scss': '$red: #f00;\n@import url("https://fonts.acme.dev/a.css");\n:root { --ui-danger: #{$red} }\n[data-theme="dark"] { --ui-danger: #a00 }\n'
    }, ['src/tokens.css', 'src/colors.scss']))!;

    expect(css).toMatch(/^@import (?:url\()?"https:\/\/fonts\.acme\.dev\/a\.css"/);
    expect(css).toContain('--ui-accent: light-dark(blue, cyan);');
    expect(tokens).toEqual([{ name: '--ui-gap', value: '4px' }, { name: '--ui-accent', value: 'light-dark(blue, cyan)', description: 'The actions' }, { name: '--ui-danger', value: '#f00' }]);
  });

  it('gives a token a stylesheet declares again the value the page uses, the last one', async () => {
    const { tokens } = (await read({ 'src/base.css': '/* The actions */\n:root { --ui-accent: blue }\n', 'src/brand.css': ':root { --ui-accent: red }\n.dark { --ui-accent: pink }\n' }))!;

    expect(tokens).toEqual([{ name: '--ui-accent', value: 'red' }]);
  });

  it('leaves the build of the library after it in production, in a shell setting no NODE_ENV', async () => {
    vi.stubEnv('NODE_ENV', undefined);

    await read({ 'src/tokens.css': ':root { --ui-gap: 4px }\n' });

    expect(process.env.NODE_ENV).toBe('production');
  });

  it('gives none to a library listing none', async () => {
    expect(await read({}, [])).toBeUndefined();
    expect(await readLibraryTokens({ name: '@acme/ui', root, entry: '', ssr: false, customElements: [] })).toBeUndefined();
  });

  it('refuses a stylesheet that is missing', async () => {
    await expect(read({}, ['src/none.css'])).rejects.toThrow(`Cannot find ${root}/src/none.css, which the tokens of the library @acme/ui list`);
  });

  it('refuses a stylesheet that does not compile, with the message of its compiler', async () => {
    const failed = read({ 'src/tokens.scss': ':root { --ui-gap: #{$missing} }' });

    await expect(failed).rejects.toBeInstanceOf(XaendarPluginError);
    await expect(failed).rejects.toThrow(/^The tokens of the library @acme\/ui do not compile: .*Undefined variable/s);
  });

  it('closes the process of the compiler of sass-embedded, which would keep the command open', async () => {
    const dispose = vi.fn();
    vi.stubGlobal('disposeSass', dispose);

    const { tokens } = (await read({
      'node_modules/sass-embedded/package.json': '{ "name": "sass-embedded", "version": "1.0.0", "type": "module", "main": "index.js" }',
      'node_modules/sass-embedded/index.js': 'export const initAsyncCompiler = async () => ({ compileStringAsync: async css => ({ css, loadedUrls: [] }), dispose: async () => disposeSass() });\n',
      'src/tokens.scss': ':root { --ui-gap: 4px }'
    }, ['src/tokens.scss']))!;

    expect(tokens).toEqual([{ name: '--ui-gap', value: '4px' }]);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('refuses a file named by a relative path, which the package does not hold', async () => {
    await expect(read({ 'src/tokens.css': '@font-face { src: url(\'./a.woff2\') }' })).rejects.toThrow('The tokens of the library @acme/ui read ./a.woff2, a file its package does not hold');
    expect(await read({ 'src/tokens.css': '/* url(a.png) */ :root { --a: url(data:image/png;base64,AA); --b: url("https://a.dev/b.png"); --c: url(#d); --d: url(/e.png) }' })).toBeDefined();
  });
});

describe('addTokensToPackageJson()', () => {
  it('exports the stylesheet, which has side effects', () => {
    const packageJson: LibraryPackageJson = { exports: { '.': {} }, sideEffects: ['./card.js'] };
    addTokensToPackageJson(packageJson);

    expect(packageJson).toEqual({ exports: { '.': {}, './tokens.css': './tokens.css' }, sideEffects: ['./card.js', './tokens.css'] });
  });
});

describe('addTokensToElements()', () => {
  it('adds the tokens the stylesheets and the template of an element read, the ones its JSDoc describes kept', async () => {
    await read({
      'src/card/card.css': ':host { color: var(--ui-accent); gap: var(--ui-gap, 1px); margin: var(--card-margin) }',
      'src/card/card.html': '<b style="color: var(--ui-danger)"></b>',
      'src/tile.css': 'a { color: red }'
    }, []);
    const component = (metadata: object): ComponentOrDirectiveMetadata => metadata as ComponentOrDirectiveMetadata;
    const analysis = {
      base: `${root}/src`,
      declarations: new Map([
        ['card/card#Card', component({ styleUrls: ['./card.css'], templateUrl: './card.html' })],
        ['tile#Tile', component({ styleUrls: ['./tile.css', './none.css'] })],
        ['tile#Plain', component({})]
      ])
    } as unknown as LibraryAnalysis;
    const element = (name: string) => ({ kind: 'class' as const, customElement: true as const, name, tagName: `ui-${name.toLowerCase()}` });
    const manifest: CustomElementsManifest = {
      schemaVersion: '2.1.0',
      modules: [
        { kind: 'javascript-module', path: 'card/card.js', declarations: [{ ...element('Card'), cssProperties: [{ name: '--ui-gap', description: 'Mine' }] }], exports: [] },
        { kind: 'javascript-module', path: 'tile.js', declarations: [element('Tile'), element('Plain')], exports: [] }
      ]
    };
    addTokensToElements(manifest, analysis, [{ name: '--ui-accent', value: 'red', description: 'The actions' }, { name: '--ui-gap', value: '4px' }, { name: '--ui-danger', value: '#f00' }]);

    expect(manifest.modules[0].declarations[0].cssProperties).toEqual([{ name: '--ui-gap', description: 'Mine' }, { name: '--ui-accent', default: 'red', description: 'The actions' }, { name: '--ui-danger', default: '#f00' }]);
    expect(manifest.modules[1].declarations).toEqual([element('Tile'), element('Plain')]);
  });

  it.each([['the letter of a drive', 'C:/ws/src'], ['the two slashes of a network share', '//srv/ws/src']])('finds the stylesheets of a library on Windows, whose paths begin with %s', (_case, base) => {
    vi.mocked(existsSync).mockImplementation(path => path === `${base}/card/card.css`);
    vi.mocked(readFileSync).mockReturnValue(':host { color: var(--ui-accent) }');
    const analysis = { base, declarations: new Map([['card/card#Card', { styleUrls: ['./card.css'] }]]) } as unknown as LibraryAnalysis;
    const manifest: CustomElementsManifest = {
      schemaVersion: '2.1.0',
      modules: [{ kind: 'javascript-module', path: 'card/card.js', declarations: [{ kind: 'class', customElement: true, name: 'Card', tagName: 'ui-card' }], exports: [] }]
    };
    addTokensToElements(manifest, analysis, [{ name: '--ui-accent', value: 'red' }]);

    expect(manifest.modules[0].declarations[0].cssProperties).toEqual([{ name: '--ui-accent', default: 'red' }]);
  });
});
