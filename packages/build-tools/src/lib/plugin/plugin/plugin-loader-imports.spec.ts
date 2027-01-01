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

  it('ends when another module of the folder waits for something else, as the configuration of the application', async () => {
    writeFileSync(`${root}/src/shop/index.ts`, 'export * from \'./config\';\nexport * from \'./hours\';\nexport * from \'./greeting\';\n');
    writeFileSync(`${root}/src/shop/config.ts`, 'export const config: { readonly name: string } = await Promise.resolve({ name: \'Shop\' });\n');
    writeFileSync(`${root}/src/bootstrap.ts`, 'import { enter, pages } from \'./routes\';\nimport { config, isOpen } from \'./shop\';\nif (isOpen()) {\n  await enter();\n}\n\nconst { about } = await pages.about();\nconsole.log(about(), config.name);\n');
    writeFileSync(`${root}/src/routes.ts`, 'export async function enter(): Promise<void> {\n  const { greet } = await import(\'./shop\');\n  console.log(greet(true));\n}\nexport const pages = { about: () => import(\'./about\') };\n');
    writeFileSync(`${root}/src/about.ts`, 'import { pages } from \'./routes\';\nexport function about(): string {\n  return Object.keys(pages).join();\n}\n');

    expect(await runApplication()).toEqual({ names: expect.any(Array), printed: 'welcome\nabout Shop\n', status: 0 });
  });

  it('keeps the names a file still reads, even where the minifier leaves the reading out', async () => {
    writeFileSync(`${root}/src/shop/index.ts`, 'export * from \'./config\';\nexport * from \'./hours\';\nexport * from \'./greeting\';\n');
    writeFileSync(`${root}/src/shop/config.ts`, 'export const config: { readonly name: string } = await Promise.resolve({ name: \'Shop\' });\n');
    writeFileSync(`${root}/src/shop/hours.ts`, 'export const HOURS = { open: 9, close: 18 };\n');
    writeFileSync(`${root}/src/bootstrap.ts`, 'import { enter, pages } from \'./routes\';\nimport { config } from \'./shop\';\nawait enter();\nconst { about } = await pages.about();\nconsole.log(about(), config.name);\n');
    writeFileSync(`${root}/src/routes.ts`, 'import { HOURS } from \'./shop\';\nfunction trace(name: string, _hours?: object): void {\n  console.log(name);\n}\n\nexport async function enter(): Promise<void> {\n  trace(\'enter\', HOURS);\n  const { greet } = await import(\'./shop\');\n  console.log(greet(true));\n}\nexport const pages = { about: () => import(\'./about\') };\n');
    writeFileSync(`${root}/src/about.ts`, 'import { pages } from \'./routes\';\nimport { config } from \'./shop\';\nexport function about(): string {\n  return `${Object.keys(pages).join()} of ${config.name}`;\n}\n');

    expect(await runApplication()).toEqual({ names: expect.any(Array), printed: 'enter\nwelcome\nabout of Shop Shop\n', status: 0 });
  });

  it('never gives the same name to a file with another content: the browsers keep it for good', async () => {
    writeFileSync(`${root}/src/bootstrap.ts`, 'import \'./bootstrap.css\';\nimport { isOpen } from \'./shop\';\nif (isOpen()) {\n  const { about } = await import(\'./about\');\n  console.log(await about());\n}\n\nexport {};\n');
    // It lists what the shop needs: no longer the file of bootstrap.ts, nor its stylesheet
    writeFileSync(`${root}/src/about.ts`, 'export async function about(): Promise<string> {\n  const { greet } = await import(\'./shop\');\n  return greet(true);\n}\n');
    writeFileSync(`${root}/src/css.d.ts`, 'declare module \'*.css\';\n');
    const release = async (color: string) => {
      writeFileSync(`${root}/src/bootstrap.css`, `body { color: ${color}; }\n`);
      return new Map((await buildApplication()).map(({ code, fileName }) => [fileName, code]));
    };
    const first = await release('red'), second = Array.from(await release('blue'));

    expect(second.filter(([name, code]) => first.get(name) !== code).map(([name]) => name).sort()).toEqual([/^assets\/bootstrap-/, /^assets\/index-/].map(name => expect.stringMatching(name)));
    expect(second.filter(([name, code]) => first.has(name) && first.get(name) !== code)).toEqual([]);
  });
});
