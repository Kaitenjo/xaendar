import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build, type BuildEnvironmentOptions, type Rolldown } from 'vite';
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
   * @param options - The options of its build: without the ones of the preloads, Vite adds none.
   * @returns The files.
   */
  async function buildApplication(options: BuildEnvironmentOptions = {}): Promise<Rolldown.OutputChunk[]> {
    const { output } = await build({ root: `${root}/src`, configFile: false, logLevel: 'silent', plugins: [xaendarPlugin()], build: { outDir: `${root}/dist`, emptyOutDir: true, modulePreload: false, ...options } }) as Rolldown.RolldownOutput;
    return output.filter(file => file.type === 'chunk');
  }

  /**
   * Builds the application and runs it with Node, which ends with the code 13 when the top level of a module waits forever.
   *
   * @param options - The options of its build.
   * @returns The names of the files, what they print and the code Node ends with.
   */
  async function runApplication(options?: BuildEnvironmentOptions): Promise<{ names: string[], printed: string, status: number | null }> {
    const files = await buildApplication(options);
    // Node has no events of the page: what Vite preloads the files with listens to them
    const page = 'data:text/javascript,globalThis.addEventListener = () => {};';
    const { status, stdout } = spawnSync(process.execPath, ['--import', page, `${root}/dist/${files.find(({ isEntry }) => isEntry)!.fileName}`], { encoding: 'utf8' });
    return { names: files.map(({ fileName }) => fileName), printed: stdout, status };
  }

  it.each([undefined, false])('ends when a guard loads on demand a part of a folder whose other part the code already holds (minify: %s)', async minify => {
    expect(await runApplication({ rolldownOptions: { output: { minify } } })).toEqual({ names: expect.arrayContaining([expect.stringMatching(/^assets\/shop-/)]), printed: 'welcome\nstarted\n', status: 0 });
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

  it('ends when a part of the folder loads something on demand too, by the helper of Vite preloading the files', async () => {
    writeFileSync(`${root}/src/shop/hours.ts`, 'export function isOpen(): boolean {\n  return true;\n}\nexport async function greetLater(): Promise<string> {\n  return (await import(\'./later\')).later;\n}\n');
    writeFileSync(`${root}/src/shop/later.ts`, 'export const later = \'later\';\n');
    writeFileSync(`${root}/src/routes.ts`, 'import { greetLater, isOpen } from \'./shop\';\nexport async function enter(): Promise<void> {\n  const { greet } = await import(\'./shop\');\n  console.log(greet(isOpen()), await greetLater());\n}\n');

    expect(await runApplication({ modulePreload: { polyfill: false, resolveDependencies: () => [] } })).toEqual({ names: expect.any(Array), printed: 'welcome later\nstarted\n', status: 0 });
  });

  it.each([
    // Rolldown takes the call for one doing nothing, as the package says, without writing it
    ['a function of a package makes a schema at its top level', 'import * as schemas from \'calendar\';\nexport const HOURS = schemas.object({ open: 9 });\nexport const isOpen = (): boolean => \'open\' in HOURS;\n', '/* @__NO_SIDE_EFFECTS__ */\nexport function object(shape) {\n  return shape;\n}\n'],
    ['it uses a package written in CommonJS', 'import { days } from \'calendar\';\nexport const isOpen = (): boolean => days().length > 0;\n', '\'use strict\';\nexports.days = days;\nfunction days() {\n  return [\'monday\'];\n}\n']
  ])('ends whatever a part of the folder does: %s', async (_case, hours, calendar) => {
    mkdirSync(`${root}/node_modules/calendar`, { recursive: true });
    writeFileSync(`${root}/node_modules/calendar/package.json`, JSON.stringify({ name: 'calendar', main: 'index.js', type: calendar.includes('export ') ? 'module' : 'commonjs' }));
    writeFileSync(`${root}/node_modules/calendar/index.js`, calendar);
    writeFileSync(`${root}/node_modules/calendar/index.d.ts`, 'export function object(shape: object): object;\nexport function days(): readonly string[];\n');
    writeFileSync(`${root}/src/shop/hours.ts`, hours);

    expect(await runApplication()).toEqual({ names: expect.any(Array), printed: 'welcome\nstarted\n', status: 0 });
  });

  it('ends when the folder a guard loads reads the table of the routes', async () => {
    writeFileSync(`${root}/src/shop/index.ts`, 'export * from \'./hours\';\nexport * from \'./greeting\';\nexport * from \'./links\';\n');
    writeFileSync(`${root}/src/shop/links.ts`, 'import { NAMES } from \'../names\';\nexport const links = (): string => NAMES.join();\n');
    writeFileSync(`${root}/src/names.ts`, 'export const NAMES: string[] = JSON.parse(\'["home", "shop"]\');\n');
    writeFileSync(`${root}/src/routes.ts`, 'import { NAMES } from \'./names\';\nexport async function enter(): Promise<void> {\n  const { greet, links } = await import(\'./shop\');\n  console.log(greet(NAMES.length > 0), links());\n}\n');
    writeFileSync(`${root}/src/bootstrap.ts`, 'import { enter } from \'./routes\';\nimport { isOpen } from \'./shop\';\nawait enter();\nconsole.log(isOpen());\n');

    expect(await runApplication()).toEqual({ names: expect.any(Array), printed: 'welcome home,shop\ntrue\n', status: 0 });
  });

  it('runs the root after the configuration bootstrap.ts loads first, from the folder the root uses too', async () => {
    writeFileSync(`${root}/src/bootstrap.ts`, 'const { config, loadConfig } = await import(\'./shop\');\nawait loadConfig();\nawait import(\'./root\');\nconsole.log(`started ${config.name}`);\nexport {};\n');
    writeFileSync(`${root}/src/shop/index.ts`, 'export * from \'./config\';\nexport * from \'./hours\';\nexport * from \'./greeting\';\n');
    writeFileSync(`${root}/src/shop/config.ts`, 'export const config = { name: \'\' };\nexport async function loadConfig(): Promise<void> {\n  config.name = await Promise.resolve(\'Shop\');\n}\n');
    writeFileSync(`${root}/src/root.ts`, 'import { config, greet } from \'./shop\';\nconsole.log(greet(config.name === \'Shop\'));\n');

    expect(await runApplication()).toEqual({ names: expect.any(Array), printed: 'welcome\nstarted Shop\n', status: 0 });
  });

  it('runs the pages after the configuration too when the part of the folder they use needs a module sharing its file with another', async () => {
    writeFileSync(`${root}/src/bootstrap.ts`, 'const { loadConfig } = await import(\'./shop\');\nawait loadConfig();\nfor (const load of [() => import(\'./root\'), () => import(\'./cart\'), () => import(\'./about\')]) {\n  await load();\n}\n\nexport {};\n');
    writeFileSync(`${root}/src/shop/index.ts`, 'export * from \'./config\';\nexport * from \'./hours\';\nexport * from \'./greeting\';\n');
    writeFileSync(`${root}/src/shop/config.ts`, 'export const config = { currency: \'\' };\nexport async function loadConfig(): Promise<void> {\n  config.currency = await Promise.resolve(\'EUR\');\n}\n');
    writeFileSync(`${root}/src/shop/hours.ts`, 'import { fail } from \'../fail\';\nexport const isOpen = (): boolean => new Date().getFullYear() > 2000 || fail();\n');
    writeFileSync(`${root}/src/fail.ts`, 'export function fail(): never {\n  throw new Error(\'closed\');\n}\n');
    // It reads the configuration as it runs, and goes with fail(), which the same three files need
    writeFileSync(`${root}/src/price.ts`, 'import { config } from \'./shop/config\';\nconst { currency } = config;\nexport const price = (value: number): string => `${value} ${currency}`;\n');
    for (const page of ['root', 'cart']) {
      writeFileSync(`${root}/src/${page}.ts`, `import { price } from './price';\nimport { isOpen } from './shop';\nconsole.log('${page}', isOpen(), price(1));\n`);
    }

    writeFileSync(`${root}/src/about.ts`, 'import { fail } from \'./fail\';\nimport { price } from \'./price\';\nconsole.log(\'about\', fail.length, price(2));\n');

    expect(await runApplication()).toEqual({ names: expect.arrayContaining([expect.stringMatching(/^assets\/hours-/), expect.stringMatching(/^assets\/price-/)]), printed: 'root true 1 EUR\ncart true 1 EUR\nabout 0 2 EUR\n', status: 0 });
  });

  it('runs what a part of the folder does, though its file takes the helpers of Rolldown from one the folder does not need', async () => {
    mkdirSync(`${root}/node_modules/calendar`, { recursive: true });
    writeFileSync(`${root}/node_modules/calendar/package.json`, JSON.stringify({ name: 'calendar', main: 'index.js' }));
    writeFileSync(`${root}/node_modules/calendar/index.js`, 'exports.days = () => [\'monday\'];\n');
    writeFileSync(`${root}/node_modules/calendar/index.d.ts`, 'export function days(): readonly string[];\n');
    writeFileSync(`${root}/src/bootstrap.ts`, 'const { greet } = await import(\'./shop\');\nconsole.log(greet(true));\nawait import(\'./root\');\nexport {};\n');
    writeFileSync(`${root}/src/shop/hours.ts`, 'import { days } from \'calendar\';\nconsole.log(\'hours\');\nexport const isOpen = (): boolean => true;\nconst first = (): string => days()[0];\n');
    writeFileSync(`${root}/src/total.ts`, 'export const total = (): number => 3;\n');
    writeFileSync(`${root}/src/root.ts`, 'import { days } from \'calendar\';\nimport * as shop from \'./shop\';\nimport { total } from \'./total\';\nconsole.log(\'root\', Object.keys(shop).join(), days().length, total());\nawait import(\'./about\');\n');
    writeFileSync(`${root}/src/about.ts`, 'import { days } from \'calendar\';\nimport { greet } from \'./shop/greeting\';\nimport { total } from \'./total\';\nconsole.log(\'about\', greet(false), days().length, total());\n');

    expect(await runApplication()).toEqual({ names: expect.any(Array), printed: 'hours\nwelcome\nroot greet,isOpen 1 3\nabout closed 1 3\n', status: 0 });
  });

  it('ends when two pages share a module waiting for a part of the folder, whose other part they use', async () => {
    writeFileSync(`${root}/src/bootstrap.ts`, 'for (const load of [() => import(\'./cart\'), () => import(\'./about\')]) {\n  await load();\n}\n\nexport {};\n');
    writeFileSync(`${root}/src/session.ts`, 'const { greet } = await import(\'./shop\');\nexport const session = { title: greet(true) };\n');
    for (const page of ['cart', 'about']) {
      writeFileSync(`${root}/src/${page}.ts`, `import { session } from './session';\nimport { isOpen } from './shop';\nconsole.log('${page}', session.title, isOpen());\n`);
    }

    expect(await runApplication()).toEqual({ names: expect.arrayContaining([expect.stringMatching(/^assets\/hours-/)]), printed: 'cart welcome true\nabout welcome true\n', status: 0 });
  });

  it('runs what a file needs of the one where the configuration puts other modules too', async () => {
    writeFileSync(`${root}/src/bootstrap.ts`, 'const { greet } = await import(\'./shop\');\nconsole.log(greet(true));\nawait import(\'./cart\');\nexport {};\n');
    writeFileSync(`${root}/src/shop/index.ts`, 'import \'../log\';\nexport * from \'./hours\';\nexport * from \'./greeting\';\n');
    writeFileSync(`${root}/src/log.ts`, 'console.log(\'log\');\nexport {};\n');
    writeFileSync(`${root}/src/cart.ts`, 'import { isOpen } from \'./shop\';\nimport { total } from \'./total\';\nconsole.log(\'cart\', isOpen(), total());\n');
    writeFileSync(`${root}/src/total.ts`, 'export const total = (): number => 3;\n');

    expect(await runApplication({ rolldownOptions: { output: { codeSplitting: { includeDependenciesRecursively: false, groups: [{ name: 'shared', test: /src\/(log|total|shop\/hours)\.ts$/ }] } } } })).toEqual({ names: expect.arrayContaining([expect.stringMatching(/^assets\/shared-/)]), printed: 'log\nwelcome\ncart true 3\n', status: 0 });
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

  describe('two releases, whose files the browsers keep for good by their names', () => {
    /**
     * Builds the application again, after a change of a file.
     *
     * @param path - The file.
     * @param contents - Its contents in the first release, and in the second one.
     * @param options - The options of both builds.
     * @returns The names of the files of the second release that the first did not have, and of the ones it had with another
     * code.
     */
    async function release(path: string, contents: readonly [string, string], options?: BuildEnvironmentOptions): Promise<{ added: string[], changed: string[] }> {
      const [first, second] = [new Map<string, string>(), new Map<string, string>()];
      for (const [index, files] of [first, second].entries()) {
        writeFileSync(`${root}/src/${path}`, contents[index]);
        (await buildApplication(options)).forEach(({ code, fileName }) => files.set(fileName, code));
      }

      const names = Array.from(second.keys()).sort();
      return { added: names.filter(name => !first.has(name)), changed: names.filter(name => first.has(name) && first.get(name) !== second.get(name)) };
    }

    it('gives no file the same name with another content', async () => {
      writeFileSync(`${root}/src/bootstrap.ts`, 'import \'./bootstrap.css\';\nimport { isOpen } from \'./shop\';\nif (isOpen()) {\n  const { about } = await import(\'./about\');\n  console.log(await about());\n}\n\nexport {};\n');
      // It lists what the shop needs: no longer the file of bootstrap.ts, nor its stylesheet
      writeFileSync(`${root}/src/about.ts`, 'export async function about(): Promise<string> {\n  const { greet } = await import(\'./shop\');\n  return greet(true);\n}\n');
      writeFileSync(`${root}/src/css.d.ts`, 'declare module \'*.css\';\n');

      expect(await release('bootstrap.css', ['body { color: red; }\n', 'body { color: blue; }\n'])).toEqual({ added: [/^assets\/bootstrap-/, /^assets\/index-/].map(name => expect.stringMatching(name)), changed: [] });
    });

    it('nor with an import map, where a file names the others without their content', async () => {
      writeFileSync(`${root}/src/bootstrap.ts`, 'const { greet } = await import(\'./shop\');\nconsole.log(greet(true));\nexport const pages = [() => import(\'./cart\'), () => import(\'./about\')];\n');
      writeFileSync(`${root}/src/total.ts`, 'export const total = (): number => 3;\n');
      for (const page of ['cart', 'about']) {
        writeFileSync(`${root}/src/${page}.ts`, `import { isOpen } from './shop';\nimport { total } from './total';\nconsole.log('${page}', isOpen(), total());\n`);
      }

      // The greeting comes to need the files of the pages, which bootstrap.ts then lists with the one of the folder
      const greeting = 'export function greet(isIn: boolean): string {\n  return isIn ? \'welcome\' : \'closed\';\n}\n';
      const contents = [greeting, `import { total } from '../total';\nimport { isOpen } from './hours';\n${greeting.replace('isIn ?', 'isIn && isOpen() && total() ?')}`] as const;

      expect(await release('shop/greeting.ts', contents, { chunkImportMap: true, modulePreload: { polyfill: false } })).toEqual({ added: expect.arrayContaining([expect.stringMatching(/^assets\/bootstrap-/)]), changed: [] });
    });
  });
});
