import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build, type InlineConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLibraryFoldersPlugin } from './library-folders-plugin.utils';

/**
 * The folder of the workspace.
 */
let dir: string;

/**
 * Writes files of the workspace, holding their own path.
 *
 * @param files - The paths, from its folder.
 */
function write(...files: string[]): void {
  files.forEach(file => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), `// ${file}`);
  });
}

/**
 * Builds the application with Vite.
 *
 * @param options - The options of the build, into `dist` by default.
 * @param folders - The folders of the libraries, from the one of the workspace.
 */
async function buildApplication(options: InlineConfig['build'], ...folders: string[]): Promise<void> {
  await build({
    root: join(dir, 'src'),
    configFile: false,
    logLevel: 'silent',
    plugins: [createLibraryFoldersPlugin(folders.map(folder => join(dir, folder)))],
    build: { outDir: '../dist', emptyOutDir: true, ...options }
  });
}

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-library-folders-')));
  write('src/main.js', 'dist/old.js', 'dist/assets/old.js', 'dist/ui/index.js', 'dist/packages/forms/index.js', 'dist/packages/old/index.js', 'dist/.git/HEAD');
  writeFileSync(join(dir, 'src/index.html'), '<script type="module" src="/main.js"></script>');
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('createLibraryFoldersPlugin()', () => {
  it('leaves the packages of the libraries in the folder of the application, at any depth, and empties the rest', async () => {
    await buildApplication({}, 'dist/ui', 'dist/packages/forms', 'dist/never-built');

    expect(readdirSync(join(dir, 'dist')).sort()).toEqual(['.git', 'assets', 'index.html', 'packages', 'ui']);
    expect(existsSync(join(dir, 'dist/assets/old.js'))).toBe(false);
    expect(readdirSync(join(dir, 'dist/packages'))).toEqual(['forms']);
    expect(readdirSync(join(dir, 'dist/ui'))).toEqual(['index.js']);
  });

  it('builds into a folder that does not exist yet', async () => {
    rmSync(join(dir, 'dist'), { recursive: true });
    await buildApplication({}, 'dist/ui');

    expect(readdirSync(join(dir, 'dist')).sort()).toEqual(['assets', 'index.html']);
  });

  it('leaves the folder to Vite when it holds no library', async () => {
    await buildApplication({}, 'packages/ui', 'dist');

    expect(readdirSync(join(dir, 'dist')).sort()).toEqual(['.git', 'assets', 'index.html']);
  });

  it('empties nothing when Vite would not: emptyOutDir turned off, a folder out of its root by default, a build not written', async () => {
    await buildApplication({ emptyOutDir: false }, 'dist/ui');
    await buildApplication({ emptyOutDir: undefined }, 'dist/ui');
    await buildApplication({ write: false }, 'dist/ui');

    expect(existsSync(join(dir, 'dist/old.js'))).toBe(true);
  });

  it('empties nothing by default when the folder of the build is the root of Vite, which holds the project', async () => {
    write('src/dist/ui/index.js', 'src/notes.txt');
    await buildApplication({ outDir: '.', emptyOutDir: undefined }, 'src/dist/ui');

    expect(readdirSync(join(dir, 'src')).sort()).toEqual(['assets', 'dist', 'index.html', 'main.js', 'notes.txt']);
  });

  it('leaves a link leading to a library as it is, with what its folder holds', async () => {
    write('shared/ui/index.js', 'shared/other/index.js');
    symlinkSync(join(dir, 'shared'), join(dir, 'dist/libs'), 'junction');
    await buildApplication({}, 'dist/libs/ui');

    expect(readdirSync(join(dir, 'dist')).sort()).toEqual(['.git', 'assets', 'index.html', 'libs']);
    expect(readdirSync(join(dir, 'shared')).sort()).toEqual(['other', 'ui']);
  });

  it('empties the folders the outputs of the bundler name, in place of the one of the build', async () => {
    write('site/old.js', 'site/legacy/old.js', 'site/ui/index.js');
    await buildApplication({ rolldownOptions: { output: { dir: join(dir, 'site') } } }, 'dist/ui');

    // No library in the folder written: Vite empties it, and the other one is not of the build
    expect(readdirSync(join(dir, 'site')).sort()).toEqual(['assets', 'index.html']);
    expect(existsSync(join(dir, 'dist/old.js'))).toBe(true);

    write('site/old.js', 'site/legacy/old.js', 'site/ui/index.js');
    await buildApplication({ rolldownOptions: { output: [{ dir: join(dir, 'site') }, { dir: join(dir, 'site/legacy') }, {}] } }, 'site/ui');

    expect(readdirSync(join(dir, 'site')).sort()).toEqual(['assets', 'index.html', 'legacy', 'ui']);
    expect(readdirSync(join(dir, 'site/legacy')).sort()).toEqual(['assets', 'index.html']);
    expect(readdirSync(join(dir, 'dist')).sort()).toEqual(['.git', 'assets', 'index.html']);
  });

  it('empties the folder once for a build, and again when a watched one starts over', () => {
    const plugin = createLibraryFoldersPlugin([join(dir, 'dist/ui')]);
    const context = { environment: { config: { root: dir, build: { outDir: 'dist', emptyOutDir: null, write: true, rolldownOptions: {} } } } };
    const start = (): void => (plugin.renderStart as { handler: () => void }).handler.call(context);

    // A change before the plugin emptied the folder leaves the choice to the configuration
    (plugin.watchChange as () => void).call(context);
    start();
    write('dist/first.js');
    start();
    expect(readdirSync(join(dir, 'dist')).sort()).toEqual(['.git', 'first.js', 'ui']);
    expect(context.environment.config.build.emptyOutDir).toBe(false);

    (plugin.watchChange as () => void).call(context);
    start();
    expect(readdirSync(join(dir, 'dist')).sort()).toEqual(['.git', 'ui']);
  });
});
