import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({
  readFileSync: vi.fn(),
  existsSync: vi.fn()
}));

import type { Entry } from '../../../types/entry.type';
import { buildLibraryStructure } from '../../generate/library/library-structure/library-structure';
import { CLIENT_RENDERING, ROUTED_CLIENT_RENDERING, ROUTED_SERVER_RENDERING, SERVER_RENDERING } from '../rendering/rendering';
import { buildStructure } from './structure';

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(existsSync).mockImplementation((path) => path === resolve(import.meta.dirname, '../../../../package.json'));
});

describe('buildStructure()', () => {
  it('builds the full project entry tree pinned to the CLI\'s own package.json version', () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));

    const entries = buildStructure({ name: 'my-app', style: 'scss', rendering: CLIENT_RENDERING });

    expect(entries.map((entry) => entry.name)).toEqual(['package.json', 'xaendar.json', 'vite.config.ts', 'tsconfig.json', '.gitignore', 'src']);

    const packageJsonEntry = entries.find((entry) => entry.name === 'package.json');
    expect(packageJsonEntry?.type).toBe('file');
    expect((packageJsonEntry as { content: string }).content).toContain('^1.2.3');

    const xaendarJsonEntry = entries.find((entry) => entry.name === 'xaendar.json');
    expect((xaendarJsonEntry as { content: string }).content).toContain('"style": "scss"');
  });

  it('reads the version from the nearest package.json found walking up from the running module\'s own directory', () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));

    buildStructure({ name: 'my-app', style: 'css', rendering: CLIENT_RENDERING });

    expect(readFileSync).toHaveBeenCalledWith(resolve(import.meta.dirname, '../../../../package.json'), 'utf8');
  });

  it('derives the root component name by appending "-root" to the project name', () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));

    const entries = buildStructure({ name: 'my-app', style: 'css', rendering: CLIENT_RENDERING });
    const srcEntry = entries.find((entry) => entry.name === 'src');
    const children = srcEntry && 'children' in srcEntry ? srcEntry.children : undefined;

    expect(children?.map((entry) => entry.name)).toEqual(['index.html', 'main.ts', 'bootstrap.ts', 'my-app-root', 'styles.css']);

    const componentEntry = children?.find((entry) => entry.name === 'my-app-root');
    expect(componentEntry?.type).toBe('generateComponent');

    const indexHtmlEntry = children?.find((entry) => entry.name === 'index.html');
    expect((indexHtmlEntry as { content: string }).content).toContain('my-app-root');
  });

  it('names the global stylesheet, links it and installs its compiler after the style of the project', () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));

    const entries = buildStructure({ name: 'my-app', style: 'sass', rendering: CLIENT_RENDERING });
    const srcEntry = entries.find((entry) => entry.name === 'src');
    const children = srcEntry && 'children' in srcEntry ? srcEntry.children : undefined;
    const stylesEntry = children?.find((entry) => entry.name === 'styles.sass');
    const indexHtmlEntry = children?.find((entry) => entry.name === 'index.html');
    const packageJsonEntry = entries.find((entry) => entry.name === 'package.json');

    expect((stylesEntry as { content: string }).content).toContain('  box-sizing: border-box\n');
    expect((indexHtmlEntry as { content: string }).content).toContain('href="./styles.sass"');
    expect((packageJsonEntry as { content: string }).content).toContain('"sass": ');
  });

  it('adds the server and the entry rendering a page on the server to a project rendering on the server', () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));

    const entries = buildStructure({ name: 'my-app', style: 'css', rendering: SERVER_RENDERING });
    const srcEntry = entries.find((entry) => entry.name === 'src');
    const children = srcEntry && 'children' in srcEntry ? srcEntry.children : undefined;
    const content = (name: string, list = entries) => (list.find((entry) => entry.name === name) as { content: string }).content;

    expect(entries.map((entry) => entry.name)).toEqual(['package.json', 'xaendar.json', 'vite.config.ts', 'tsconfig.json', '.gitignore', 'server.ts', 'src']);
    expect(children?.map((entry) => entry.name)).toEqual(['index.html', 'main.ts', 'bootstrap.ts', 'my-app-root', 'styles.css', 'entry-server.ts']);
    expect(content('server.ts')).toContain('const FALLBACK = \'<my-app-root></my-app-root>\';');
    expect(content('entry-server.ts', children)).toContain('(request ? renderToStream : renderPage)(MyAppRootComponent, undefined, { url, request, signal: AbortSignal.timeout(RENDER_TIMEOUT) })');
    expect(content('package.json')).toContain('"@xaendar/ssr": "^1.2.3"');
    expect(content('xaendar.json')).toContain('"entry": "src/entry-server",');
    expect(content('vite.config.ts')).toContain('../dist/client');
    expect(content('tsconfig.json')).toContain('"include": ["src/**/*.ts", "server.ts"],');
    expect(content('index.html', children)).toContain('<!--xd-ssr-->');
  });

  describe('of a project with i18n', () => {
    /**
     * Builds the structure of a project with i18n.
     *
     * @param rendering - Where it renders its pages.
     * @param mode - How it speaks its languages.
     * @returns Its entries, its folder `src` and a reader of the files.
     */
    function build(rendering: typeof CLIENT_RENDERING, mode: 'build' | 'runtime' = 'build') {
      vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));
      const entries = buildStructure({ name: 'my-app', style: 'css', rendering, i18n: mode });
      const srcEntry = entries.find((entry) => entry.name === 'src');
      const children: Entry[] = srcEntry && 'children' in srcEntry ? srcEntry.children ?? [] : [];
      const content = (name: string, list: Entry[] = entries) => (list.find((entry) => entry.name === name) as { content: string }).content;
      return { entries, children, content };
    }

    it('declares its languages and depends on @xaendar/i18n, whose compiler extension builds each of them', () => {
      const { content } = build(CLIENT_RENDERING);

      expect(JSON.parse(content('xaendar.json')).i18n).toEqual({ sourceLocale: 'en', locales: { it: 'locale/messages.it.json' } });
      expect(content('package.json')).toContain('"@xaendar/i18n": "^1.2.3"');
    });

    it('holds the empty catalog of each language, and a root template marking messages', () => {
      const { entries, children } = build(CLIENT_RENDERING);

      expect(entries.map((entry) => entry.name)).toEqual(['package.json', 'xaendar.json', 'vite.config.ts', 'tsconfig.json', '.gitignore', 'locale', 'src']);
      expect(entries.find((entry) => entry.name === 'locale')).toEqual({
        type: 'directory',
        name: 'locale',
        children: [
          { type: 'file', name: 'messages.en.json', content: '{}\n' },
          { type: 'file', name: 'messages.it.json', content: '{}\n' }
        ]
      });
      const template = children.find((entry) => entry.name === 'my-app-root/my-app-root.xd.component.html') as { content: string };
      expect(template.content).toContain('<h1 i18n="Title of the welcome page">Welcome to Xaendar!</h1>');
      expect(template.content).toContain('@plural (unread');
      expect(template.content).not.toContain('xd-router-outlet');
    });

    it('keeps the outlet of the router in the root template', () => {
      const { children, content } = build(ROUTED_CLIENT_RENDERING);

      expect(content('my-app-root/my-app-root.xd.component.html', children)).toContain('<xd-router-outlet />');
    });

    it('serves each language under its prefix when it renders on the server', () => {
      const { entries, content } = build(ROUTED_SERVER_RENDERING);

      expect(content('server.ts')).toContain('negotiateLocale');
      expect(content('server.ts')).toContain('const DIST = resolve(import.meta.dirname, \'dist\');');
      expect(content('server.ts')).toContain('const FALLBACK = \'<my-app-root></my-app-root>\';');
      expect(entries.filter((entry) => entry.name === 'server.ts')).toHaveLength(1);
    });

    describe('in the mode runtime', () => {
      it('starts every language in bootstrap.ts, entry-server.ts and server.ts, and changes it in the root component', () => {
        const { entries, children, content } = build(ROUTED_SERVER_RENDERING, 'runtime');

        expect(JSON.parse(content('xaendar.json')).i18n).toMatchObject({ mode: 'runtime', url: 'prefix' });
        expect(content('server.ts')).toContain('const prefixed = manifest.url === \'prefix\';');
        expect(content('bootstrap.ts', children)).toContain('withBases(catalogs.bases!, setLocale)');
        expect(content('entry-server.ts', children)).toContain('withBases(catalogs.bases!)');
        expect(content('my-app-root/my-app-root.xd.component.html', children)).toContain('(click)="choose(language.tag)"');
        expect(content('my-app-root/my-app-root.xd.component.html', children)).toContain('<xd-router-outlet />');
        expect(content('my-app-root/my-app-root.xd.component.ts', children)).toContain('switchBase(this.router, tag)');
        expect(entries.filter(entry => entry.name === 'server.ts')).toHaveLength(1);
        expect(children.filter(entry => entry.name === 'entry-server.ts')).toHaveLength(1);
      });

      it('remembers the language chosen in a project without a router, whose URLs do not tell it', () => {
        const { children, content } = build(CLIENT_RENDERING, 'runtime');

        expect(JSON.parse(content('xaendar.json')).i18n).toMatchObject({ mode: 'runtime', url: 'none' });
        expect(content('bootstrap.ts', children)).toContain('localStorage.getItem(\'locale\')');
        expect(content('my-app-root/my-app-root.xd.component.ts', children)).toContain('localStorage.setItem(\'locale\', tag)');
        expect(children.some(entry => entry.name === 'entry-server.ts')).toBe(false);
      });
    });

    it('leaves the server of a project without i18n as it is', () => {
      vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));
      const entries = buildStructure({ name: 'my-app', style: 'css', rendering: SERVER_RENDERING });

      expect((entries.find((entry) => entry.name === 'server.ts') as { content: string }).content).not.toContain('negotiateLocale');
      expect(entries.some((entry) => entry.name === 'locale')).toBe(false);
    });
  });

  it('adds the library to the project of a new workspace, which renders its example component', () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));
    const library = { name: '@acme/ui', folder: 'ui', ssr: true };

    const entries = buildStructure({ name: 'ui', style: 'css', rendering: CLIENT_RENDERING, library });
    const srcEntry = entries.find((entry) => entry.name === 'src');
    const children = srcEntry && 'children' in srcEntry ? srcEntry.children : undefined;
    const content = (name: string, list = entries) => (list.find((entry) => entry.name === name) as { content: string }).content;

    expect(entries.map((entry) => entry.name)).toEqual(['package.json', 'xaendar.json', 'vite.config.ts', 'tsconfig.json', '.gitignore', 'src', 'libraries']);
    expect(JSON.parse(content('xaendar.json')).libs).toEqual({ '@acme/ui': { root: 'libraries/ui', ssr: true } });
    expect(JSON.parse(content('tsconfig.json')).compilerOptions.paths['@acme/ui']).toEqual(['./libraries/ui/src/public-api.ts']);
    expect(children?.map((entry) => entry.name)).toEqual(['index.html', 'main.ts', 'bootstrap.ts', 'ui-root', 'styles.css', 'ui-root/ui-root.xd.component.html']);
    expect(content('ui-root/ui-root.xd.component.html', children)).toContain('<ui-example />');
    expect(entries.at(-1)).toEqual({
      type: 'directory',
      name: 'libraries',
      children: [{ type: 'directory', name: 'ui', children: buildLibraryStructure(library, '1.2.3') }]
    });
  });

  it('exits the process when the CLI package.json cannot be read', () => {
    vi.mocked(readFileSync).mockImplementation(() => {
      throw new Error('ENOENT');
    });
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    expect(() => buildStructure({ name: 'my-app', style: 'css', rendering: CLIENT_RENDERING })).toThrow('process.exit called');

    expect(consoleErrorSpy).toHaveBeenCalledWith('Error reading Xaendar CLI version:', expect.any(Error));
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('exits the process when the CLI package.json has no version field', () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({}));
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    expect(() => buildStructure({ name: 'my-app', style: 'css', rendering: CLIENT_RENDERING })).toThrow('process.exit called');

    expect(consoleErrorSpy).toHaveBeenCalledWith('Error reading Xaendar CLI version:', 'Unable to determine Xaendar CLI version.');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  it('exits the process when no package.json is found walking up to the filesystem root', () => {
    vi.mocked(existsSync).mockReturnValue(false);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit called');
    });

    expect(() => buildStructure({ name: 'my-app', style: 'css', rendering: CLIENT_RENDERING })).toThrow('process.exit called');

    expect(consoleErrorSpy).toHaveBeenCalledWith('Error reading Xaendar CLI version:', new Error('Unable to locate the CLI package.json.'));
    expect(exitSpy).toHaveBeenCalledWith(1);
    expect(readFileSync).not.toHaveBeenCalled();
  });

  it('gives a project with a router its packages, its table, its home page, and the bootstrap and root template starting it', () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));

    const entries = buildStructure({ name: 'my-app', style: 'css', rendering: ROUTED_CLIENT_RENDERING });
    const children = (entries.find(entry => entry.name === 'src') as { children: Entry[] }).children;
    const content = (name: string) => (children.find(entry => entry.name === name) as { content: string }).content;

    expect(children.map(entry => entry.name))
      .toEqual(['index.html', 'main.ts', 'bootstrap.ts', 'my-app-root', 'styles.css', 'app.routes.ts', 'pages', 'my-app-root/my-app-root.xd.component.html']);
    expect(children.find(entry => entry.name === 'pages')).toEqual({ type: 'directory', name: 'pages', children: [{ type: 'generateComponent', name: 'home-page' }] });
    expect(content('bootstrap.ts')).toContain('await provideRoot(provideRouter(routes));');
    expect(content('app.routes.ts')).toContain('./pages/home-page/home-page.xd.component');
    expect(content('my-app-root/my-app-root.xd.component.html')).toContain('<xd-router-outlet />');
    expect(JSON.parse((entries[0] as { content: string }).content).dependencies).toMatchObject({ '@xaendar/di': '^1.2.3', '@xaendar/router': '^1.2.3' });
    expect(JSON.parse((entries[1] as { content: string }).content)).toEqual({ name: 'my-app', customElements: ['xd-router-outlet'], generate: { components: { style: 'css' } } });
  });

  it('gives a project with a router rendering on the server the entry starting the router, and prerenders every route', () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify({ version: '1.2.3' }));

    const entries = buildStructure({ name: 'my-app', style: 'css', rendering: ROUTED_SERVER_RENDERING });
    const children = (entries.find(entry => entry.name === 'src') as { children: Entry[] }).children;

    expect(children.map(entry => entry.name)).toEqual([
      'index.html', 'main.ts', 'bootstrap.ts', 'my-app-root', 'styles.css', 'entry-server.ts', 'app.routes.ts', 'pages',
      'my-app-root/my-app-root.xd.component.html'
    ]);
    expect((children.find(entry => entry.name === 'entry-server.ts') as { content: string }).content).toContain('export { routes };');
    expect(Object.keys(JSON.parse((entries[0] as { content: string }).content).dependencies))
      .toEqual(['@xaendar/common', '@xaendar/core', '@xaendar/di', '@xaendar/reactivity', '@xaendar/router', '@xaendar/signals', '@xaendar/ssr', '@xaendar/types']);
    expect(JSON.parse((entries[1] as { content: string }).content)).toMatchObject({ customElements: ['xd-router-outlet'], ssr: { entry: 'src/entry-server', prerender: true } });
    expect(entries.map(entry => entry.name)).toContain('server.ts');
  });
});
