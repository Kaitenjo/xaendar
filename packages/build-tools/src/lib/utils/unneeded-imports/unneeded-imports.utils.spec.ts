import type { Rolldown } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import { removeUnneededImports } from './unneeded-imports.utils';

/**
 * A file of a build: the module it is made for, if any, the ones it holds with their code, and the files it imports.
 */
type TestFile = { readonly madeFor?: string, readonly modules?: Readonly<Record<string, string>>, readonly imports?: readonly string[] };

/**
 * The modules each one imports: none for the others.
 */
type TestGraph = Readonly<Record<string, readonly string[]>>;

/**
 * The import of `shop.js`, which reads nothing of it, and what stays in its place.
 */
const IMPORT = 'import { t as isOpen } from "./bootstrap.js";', REMOVED = ' '.repeat(IMPORT.length);

/**
 * The code of `shop.js` after its import.
 */
const GREETING = '\n\nconst greet = () => "welcome";\nexport { greet };\n';

/**
 * The files of an application whose `bootstrap.ts` waits for a guard, which loads the folder `shop` for its greeting, and uses
 * the hours of that folder.
 */
const FILES: Readonly<Record<string, TestFile>> = {
  'main.js': { madeFor: 'main', modules: { main: 'await import("./bootstrap.js");' } },
  'bootstrap.js': { madeFor: 'bootstrap', modules: { hours: 'const isOpen = () => true;', routes: 'const enter = async () => { await import("./shop.js"); };', bootstrap: 'await enter();' } },
  'shop.js': { madeFor: 'shop', modules: { greeting: 'const greet = () => "welcome";' }, imports: ['bootstrap.js'] }
};

/**
 * The modules of that application.
 */
const GRAPH: TestGraph = { bootstrap: ['routes', 'hours'], shop: ['hours', 'greeting'] };

/**
 * Creates a build.
 *
 * @param files - Its files by their names.
 * @param graph - Its modules.
 * @returns The files as Rolldown gives them, and the context of the hook.
 */
function createBuild(files: Readonly<Record<string, TestFile>>, graph: TestGraph) {
  const chunks = Object.fromEntries(Object.entries(files).map(([fileName, { madeFor = null, modules = {}, imports = [] }]) => [fileName, {
    fileName, imports, facadeModuleId: madeFor, moduleIds: Object.keys(modules), modules: Object.fromEntries(Object.entries(modules).map(([id, code]) => [id, { code }]))
  }])) as unknown as Record<string, Rolldown.RenderedChunk>;
  // Nothing is known of the modules Rolldown adds
  const getModuleInfo = vi.fn((id: string) => id.startsWith('\0') ? null : { importedIds: graph[id] ?? [] });

  return { chunks, context: { getModuleInfo } as unknown as Rolldown.PluginContext, getModuleInfo };
}

/**
 * Runs the function on a file of a build.
 *
 * @param name - The name of the file.
 * @param code - Its code.
 * @param files - The files of the build by their names.
 * @param graph - Its modules.
 * @param hasGroups - Whether its configuration puts modules together by itself.
 * @returns What the function gives.
 */
function remove(name: string, code: string, files: Readonly<Record<string, TestFile>>, graph: TestGraph, hasGroups: boolean): ReturnType<typeof removeUnneededImports> {
  const { chunks, context } = createBuild(files, graph);
  return removeUnneededImports(context, code, chunks[name], chunks, hasGroups);
}

/**
 * Runs the function on the file `shop.js` of the application.
 *
 * @param code - Its code.
 * @param files - The files differing from the ones of the application.
 * @param graph - The modules differing from its ones.
 * @param hasGroups - Whether its configuration puts modules together by itself.
 * @returns The code left by the function.
 */
function removeFromShop(code: string, files: Readonly<Record<string, TestFile>> = {}, graph: TestGraph = {}, hasGroups = false): string {
  const { code: kept, removed } = remove('shop.js', code, { ...FILES, ...files }, { ...GRAPH, ...graph }, hasGroups);

  expect(removed).toEqual(kept === code ? [] : ['bootstrap.js']);
  return kept;
}

describe('removeUnneededImports()', () => {
  it('removes from the file of a module loaded on demand the import of the one waiting for it, moving nothing else', () => {
    expect(removeFromShop(IMPORT + GREETING)).toBe(REMOVED + GREETING);
  });

  it('removes every form of it, whatever comes before, unless the code reads what it takes', () => {
    for (const names of ['{ isOpen }', '{ t as isOpen, "n" as hours }', 'shop', 'shop, { isOpen }', '* as shop']) {
      const line = `import ${names} from "./bootstrap.js";`;

      expect(removeFromShop(`/* L'orario è 🕘 */${line}${GREETING}`)).toBe(`/* L'orario è 🕘 */${' '.repeat(line.length)}${GREETING}`);
      expect(removeFromShop(`${line}\nexport { ${names.includes('isOpen') ? 'isOpen' : 'shop'} };\n`)).toContain(line);
    }
  });

  it('tells a name that is read from a text, a property or another name written as it is', () => {
    for (const code of ['console.log("isOpen");', 'console.log({ isOpen: true }.isOpen);', 'const check = isOpen => isOpen();\ncheck(Date);', '// isOpen']) {
      expect(removeFromShop(`${IMPORT}\n${code}`)).toBe(`${REMOVED}\n${code}`);
    }

    for (const code of ['console.log({ isOpen });', 'const check = () => isOpen();\ncheck();', 'log(isOpen), log();', 'if (false) isOpen();']) {
      expect(removeFromShop(`${IMPORT}\n${code}`)).toBe(`${IMPORT}\n${code}`);
    }
  });

  it('keeps an import taking no name, which runs a file for what it does', () => {
    expect(removeFromShop(`import "./bootstrap.js";${GREETING}`)).toBe(`import "./bootstrap.js";${GREETING}`);
  });

  it('removes the one of the file of a component that reads the folder, as the root loaded after the configuration', () => {
    const files: Record<string, TestFile> = {
      'bootstrap.js': { madeFor: 'bootstrap', modules: { bootstrap: 'await (await import("./shop.js")).load();\nawait import("./root.js");' } },
      'root.js': { madeFor: 'root', modules: { hours: 'const isOpen = () => true;', root: 'console.log(isOpen());' } },
      'shop.js': { madeFor: 'shop', imports: ['load.js', 'root.js'] },
      'load.js': { modules: { load: 'const load = async () => {};', shop: '' } }
    };
    const code = 'import { t as isOpen } from "./root.js";\nimport { load } from "./load.js";\nexport { load };\n';

    expect(remove('shop.js', code, { ...FILES, ...files }, { bootstrap: [], root: ['shop'], shop: ['load', 'hours'] }, false)).toEqual({ code: code.replace(/^.*/, line => ' '.repeat(line.length)), removed: ['root.js'] });
  });

  it('removes each one the module has no need of', () => {
    const code = 'import { a } from "./page-a.js";\nimport { greet } from "./greeting.js";\nimport { b } from "./page-b.js";\nexport { greet };\n';
    const files: Record<string, TestFile> = {
      'page-a.js': { madeFor: 'page-a' }, 'page-b.js': { madeFor: 'page-b' }, 'greeting.js': { modules: { greeting: '' } },
      'shop.js': { madeFor: 'shop', imports: ['page-a.js', 'greeting.js', 'page-b.js'] }
    };

    expect(remove('shop.js', code, { ...FILES, ...files }, GRAPH, false)).toEqual({ code: code.replace(/^import \{ [ab] .*$/gm, line => ' '.repeat(line.length)), removed: ['page-a.js', 'page-b.js'] });
    // One may hold a helper of Rolldown that the file reads: it stays, and the others go
    expect(remove('shop.js', `${code}b();`, { ...FILES, ...files }, GRAPH, false)).toEqual({ code: `${code.replace(/^.*/, line => ' '.repeat(line.length))}b();`, removed: ['page-a.js'] });
    // As long as another import of the same file is read
    expect(remove('shop.js', `import { c } from "./page-b.js";\n${code}b();`, { ...FILES, ...files }, GRAPH, false).removed).toEqual(['page-a.js']);
  });

  it('keeps the import of a file whose modules it imports, directly or through others, whatever the circles they make', () => {
    const files: Record<string, TestFile> = { 'bootstrap.js': { modules: { hours: 'const isOpen = () => true;', log: 'console.log("log");' } } };

    expect(removeFromShop(IMPORT + GREETING, files, { greeting: ['log'], log: ['shop'] })).toBe(IMPORT + GREETING);
    expect(removeFromShop(IMPORT + GREETING, files)).toBe(REMOVED + GREETING);
    expect(removeFromShop(IMPORT + GREETING, {}, { greeting: ['bootstrap'] })).toBe(IMPORT + GREETING);
  });

  it('keeps it when what it does not import there is only the module with the helpers of Rolldown, which goes in any file', () => {
    const helpers = { '\0rolldown/runtime.js': 'var __export = () => {};' }, hours = { hours: 'const isOpen = () => true;' }, session = { session: 'const session = await load();' };

    expect(removeFromShop(IMPORT + GREETING, { 'bootstrap.js': { modules: { ...helpers, ...hours } } })).toBe(IMPORT + GREETING);
    expect(removeFromShop(IMPORT + GREETING, { 'bootstrap.js': { modules: { ...helpers, ...session } } })).toBe(REMOVED + GREETING);
    // Nor what is beside it in a file that the one imported may need for the helpers alone
    for (const madeFor of [undefined, 'session']) {
      expect(removeFromShop(IMPORT + GREETING, { 'bootstrap.js': { modules: hours, imports: ['session.js'] }, 'session.js': { madeFor, modules: { ...helpers, ...session } } })).toBe(IMPORT + GREETING);
    }
  });

  it('removes the one of a file importing another that holds more, however far, unless the configuration decides what goes there', () => {
    const files: Record<string, TestFile> = {
      'bootstrap.js': { modules: { hours: 'const isOpen = () => days();' }, imports: ['calendar', 'days.js'] },
      'days.js': { modules: { days: 'const days = () => true;' }, imports: ['bootstrap.js', 'session.js'] },
      'session.js': { modules: { month: 'const month = () => 1;', session: 'const session = await load();' } }
    };
    const graph: TestGraph = { hours: ['days', 'calendar'], days: ['month'] };

    expect(removeFromShop(IMPORT + GREETING, files, graph)).toBe(REMOVED + GREETING);
    expect(removeFromShop(IMPORT + GREETING, files, graph, true)).toBe(IMPORT + GREETING);
    expect(removeFromShop(IMPORT + GREETING, files, { ...graph, month: ['session'] })).toBe(IMPORT + GREETING);
    // The file of a module tells by that one alone: its own imports are judged for it
    expect(removeFromShop(IMPORT + GREETING, { ...files, 'days.js': { ...files['days.js'], madeFor: 'days' } }, graph)).toBe(IMPORT + GREETING);
    expect(removeFromShop(IMPORT + GREETING, { ...files, 'days.js': { ...files['days.js'], madeFor: 'page' } }, graph)).toBe(REMOVED + GREETING);
    // A group may hold what the shop needs next to what needs the file of another page
    const page = { ...files, 'session.js': { ...files['session.js'], madeFor: 'session' } };
    expect(removeFromShop(IMPORT + GREETING, page, graph)).toBe(REMOVED + GREETING);
    expect(removeFromShop(IMPORT + GREETING, page, graph, true)).toBe(IMPORT + GREETING);
  });

  it('removes the one of a file several pages share, unless the configuration decides what goes there', () => {
    const files: Record<string, TestFile> = { 'bootstrap.js': { modules: { session: 'const session = await load();', hours: 'const isOpen = () => true;' } } };

    expect(removeFromShop(IMPORT + GREETING, files)).toBe(REMOVED + GREETING);
    expect(removeFromShop(IMPORT + GREETING, files, {}, true)).toBe(IMPORT + GREETING);
    // The file of a module holds only what that one alone needs, with the groups of the configuration too
    expect(removeFromShop(IMPORT + GREETING, {}, {}, true)).toBe(REMOVED + GREETING);
    expect(removeFromShop(IMPORT + GREETING, { 'bootstrap.js': { madeFor: 'bootstrap' } }, {}, true)).toBe(REMOVED + GREETING);
  });

  it('leaves the file of no module, and the imports of the packages left out of the build', () => {
    expect(removeFromShop(IMPORT + GREETING, { 'shop.js': { ...FILES['shop.js'], madeFor: undefined } })).toBe(IMPORT + GREETING);
    expect(removeFromShop(`import { t } from "shop";${GREETING}`, { 'shop.js': { madeFor: 'shop', imports: ['shop'] } })).toBe(`import { t } from "shop";${GREETING}`);
  });

  it.each([
    ['a value', 'const config = await load();', true],
    ['a value on another line, before a comment', 'const config = await\nload(); // config.json', true],
    ['a loop', 'for await (const page of pages) open(page);', true],
    ['a class', 'class Root extends (await load()) {}', true],
    ['a template', 'const title = `Shop of ${await load()}`;', true],
    ['a block', 'if (isOpen) { try { await load(); } catch {} }', true],
    ['a package left out of the build', 'import * as kit from "kit";\nawait kit.load();', true],
    ['functions', 'const a = async () => await load(); async function b() { for await (const page of pages) open(page); } class C { async load() { await load(); } }', false],
    ['functions of a package left out of the build', 'import * as kit from "kit";\nconst load = async () => { await kit.load(); };', false],
    ['a text', 'const text = "await load()", awaited = { await: text }; // await load()', false],
    ['nothing', 'const enter = () => load();', false]
  ])('removes it only when a module of the build waits at its top level: %s', (_form, waiting, isRemoved) => {
    const files: Record<string, TestFile> = { 'main.js': { madeFor: 'main', modules: { main: 'import("./bootstrap.js");' } }, 'bootstrap.js': { madeFor: 'bootstrap', modules: { hours: 'const isOpen = () => true;' } }, 'session.js': { modules: { 'node_modules/session/index.js': waiting } } };

    expect(removeFromShop(IMPORT + GREETING, files)).toBe((isRemoved ? REMOVED : IMPORT) + GREETING);
  });

  it('reads the modules of a build once for all its files', () => {
    const { chunks, context, getModuleInfo } = createBuild({ ...FILES, 'cart.js': { madeFor: 'cart', imports: ['bootstrap.js'] } }, { ...GRAPH, cart: ['greeting', 'hours'] });
    for (const name of ['shop.js', 'cart.js']) {
      expect(removeUnneededImports(context, IMPORT + GREETING, chunks[name], chunks, false).removed).toEqual(['bootstrap.js']);
    }

    expect(getModuleInfo.mock.calls.flat().toSorted()).toEqual(['bootstrap', 'cart', 'greeting', 'hours', 'shop']);
  });

  it('finds the files of other folders', () => {
    const files: Record<string, TestFile> = { 'assets/bootstrap.js': FILES['bootstrap.js'], 'main.js': FILES['main.js'], 'assets/shop.js': { madeFor: 'shop', imports: ['assets/bootstrap.js', 'main.js'] } };
    const code = `${IMPORT}\nimport { main } from "../main.js";${GREETING}`;

    expect(remove('assets/shop.js', code, files, GRAPH, false)).toEqual({ code: code.replace(/^import .*$/gm, line => ' '.repeat(line.length)), removed: ['assets/bootstrap.js', 'main.js'] });
  });

  it('leaves a code the minifier does not read', () => {
    expect(removeFromShop(`${IMPORT}\nexport const shop = <b>{isOpen()}</b>;`)).toContain(IMPORT);
  });

  it('leaves a file not written as an ES module', () => {
    expect(removeFromShop('const { isOpen } = require("./bootstrap.js");\nexports.greet = () => "welcome";')).toContain('require("./bootstrap.js")');
  });
});
