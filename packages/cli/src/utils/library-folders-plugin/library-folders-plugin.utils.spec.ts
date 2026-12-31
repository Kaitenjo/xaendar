import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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

  it('empties the folder once for a build, and again when a watched one starts over', () => {
    const plugin = createLibraryFoldersPlugin([join(dir, 'dist/ui')]);
    const context = { environment: { config: { root: dir, build: { outDir: 'dist', emptyOutDir: null, write: true } } } };
    const start = (): void => (plugin.renderStart as { handler: () => void }).handler.call(context);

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
