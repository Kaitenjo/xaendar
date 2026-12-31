import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build, type Rolldown } from 'vite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toPosixPath } from '../../utils/path/path.utils';
import { xaendarPlugin } from './plugin';

describe('the start of an application built', () => {
  let root: string;

  beforeEach(() => {
    root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-plugin-start-'))));
    const files = {
      'package.json': JSON.stringify({ type: 'module' }),
      'tsconfig.json': JSON.stringify({ compilerOptions: { strict: true, noEmit: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', types: [], skipLibCheck: true }, include: ['src'] }),
      'src/index.html': '<!DOCTYPE html><html><head></head><body><script type="module" src="./main.ts"></script></body></html>',
      'src/main.ts': 'await import(\'./bootstrap\');\nexport {};\n',
      // What waits for the guards of the first page, as provideRoot() does with the routes
      'src/bootstrap.ts': 'import { enter } from \'./routes\';\nawait enter();\nconsole.log(\'started\');\nexport {};\n',
      'src/routes.ts': 'import { isOpen } from \'./shop\';\nexport async function enter(): Promise<void> {\n  const { greet } = await import(\'./shop\');\n  console.log(greet(isOpen()));\n}\n',
      'src/shop/index.ts': 'export * from \'./hours\';\nexport * from \'./greeting\';\n',
      'src/shop/hours.ts': 'export function isOpen(): boolean {\n  return true;\n}\n',
      'src/shop/greeting.ts': 'export function greet(isOpen: boolean): string {\n  return isOpen ? \'welcome\' : \'closed\';\n}\n'
    };
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(dirname(`${root}/${path}`), { recursive: true });
      writeFileSync(`${root}/${path}`, content);
    }

    vi.spyOn(process, 'cwd').mockReturnValue(root);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    rmSync(root, { recursive: true, force: true });
  });

  /**
   * Builds the application.
   *
   * @param output - The options of its files.
   * @returns The files.
   */
  async function buildApplication(output: Rolldown.OutputOptions = {}): Promise<Rolldown.OutputChunk[]> {
    const { output: files } = await build({ root: `${root}/src`, configFile: false, logLevel: 'silent', plugins: [xaendarPlugin()], build: { outDir: `${root}/dist`, emptyOutDir: true, modulePreload: false, rolldownOptions: { output } } }) as Rolldown.RolldownOutput;
    return files.filter(file => file.type === 'chunk');
  }

  /**
   * Builds the application and runs it with Node, which ends with the code 13 when the top level of a module waits for ever.
   *
   * @param output - The options of its files.
   * @returns The names of the files, what they print and the code Node ends with.
   */
  async function runApplication(output?: Rolldown.OutputOptions): Promise<{ names: string[], printed: string, status: number | null }> {
    const files = await buildApplication(output);
    const { status, stdout } = spawnSync(process.execPath, [`${root}/dist/${files.find(({ isEntry }) => isEntry)!.fileName}`], { encoding: 'utf8' });
    return { names: files.map(({ fileName }) => fileName), printed: stdout, status };
  }

  it.each([undefined, false])('ends when a guard loads on demand a part of a folder whose other part the code already holds (minify: %s)', async minify => {
    expect(await runApplication({ minify })).toEqual({ names: expect.arrayContaining([expect.stringMatching(/^assets\/shop-/)]), printed: 'welcome\nstarted\n', status: 0 });
  });

  it('ends when the guard is in a file of its own, which a page uses too', async () => {
    writeFileSync(`${root}/src/bootstrap.ts`, 'import { enter, pages } from \'./routes\';\nimport { isOpen } from \'./shop\';\nif (isOpen()) {\n  await enter();\n}\n\nconst { about } = await pages.about();\nconsole.log(about());\n');
    writeFileSync(`${root}/src/routes.ts`, 'export async function enter(): Promise<void> {\n  const { greet } = await import(\'./shop\');\n  console.log(greet(true));\n}\nexport const pages = { about: () => import(\'./about\') };\n');
    writeFileSync(`${root}/src/about.ts`, 'import { pages } from \'./routes\';\nexport function about(): string {\n  return Object.keys(pages).join();\n}\n');

    expect(await runApplication()).toEqual({ names: expect.arrayContaining([expect.stringMatching(/^assets\/routes-/)]), printed: 'welcome\nabout\n', status: 0 });
  });

  it('gives another name to the file when it keeps its import: the browsers keep a file for good by its name', async () => {
    const output = { codeSplitting: { includeDependenciesRecursively: false, groups: [{ name: 'bootstrap', test: /\/(bootstrap|routes|hours)\.ts$/ }] } };
    const findShop = async () => (await buildApplication(output)).find(({ facadeModuleId }) => facadeModuleId === `${root}/src/shop/index.ts`)!;
    writeFileSync(`${root}/src/shop/hours.ts`, 'customElements.define(\'shop-hours\', class extends HTMLElement {});\nexport function isOpen(): boolean {\n  return true;\n}\n');
    const removed = await findShop();
    // The shop, which may render that element, is now loaded without the code starting the application too
    writeFileSync(`${root}/src/main.ts`, 'void import(\'./shop\').then(({ greet }) => console.log(greet(false)));\nawait import(\'./bootstrap\');\nexport {};\n');
    const kept = await findShop();

    expect(removed.code).not.toContain('/bootstrap-');
    expect(kept.code).toContain('/bootstrap-');
    expect(kept.fileName).not.toBe(removed.fileName);
  });
});
