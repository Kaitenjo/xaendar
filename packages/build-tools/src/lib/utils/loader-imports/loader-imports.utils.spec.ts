import type { Rolldown } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import { removeLoaderImports } from './loader-imports.utils';

/**
 * A file of a build: the modules it holds with their code, `null` for one only exporting what others declare, what it
 * imports and what it loads on demand.
 */
type TestFile = { code?: string, facade?: string, modules?: Record<string, string | null>, imports?: string[], dynamic?: string[] };

/**
 * The import of `shop.js` taking nothing from the file loading it, and what stays in its place.
 */
const IMPORT = 'import { t as isOpen } from "./bootstrap.js";', REMOVED = ' '.repeat(IMPORT.length);

/**
 * The code of `shop.js` after its import.
 */
const GREETING = '\n\nconst greet = () => "welcome";\nexport { greet };\n';

/**
 * A module defining an element.
 */
const ELEMENT = 'customElements.define("shop-hours", class extends HTMLElement {});';

/**
 * Runs the function on a file of a build.
 *
 * @param name - The name of the file.
 * @param files - The files by their names.
 * @param modules - What the modules import, by their names: nothing for the others.
 * @returns What the function gives.
 */
function remove(name: string, files: Record<string, TestFile>, modules: Record<string, string[]>): ReturnType<typeof removeLoaderImports> {
  const chunks = Object.fromEntries(Object.entries(files).map(([fileName, { dynamic = [], facade, imports = [], modules: held = {} }]) => [fileName, {
    fileName, imports, dynamicImports: dynamic, facadeModuleId: facade ?? null, moduleIds: Object.keys(held), modules: Object.fromEntries(Object.entries(held).map(([id, code]) => [id, { code }]))
  }])) as unknown as Record<string, Rolldown.RenderedChunk>;
  const context = {
    getModuleInfo: (id: string) => id.startsWith('\0') ? null : { importedIds: modules[id] ?? [], moduleSideEffects: id.endsWith('.css') ? 'no-treeshake' : true }
  } as unknown as Parameters<typeof removeLoaderImports>[0];

  return removeLoaderImports(context, files[name].code ?? '', chunks[name], chunks);
}

/**
 * Runs the function on the file `shop.js` of an application whose `bootstrap.js` waits for it, while it holds the module of
 * another part of the folder `shop`.
 *
 * @param code - The code of `shop.js`.
 * @param files - The files differing from the ones of that application.
 * @param modules - The modules differing from its ones.
 * @returns The code of `shop.js` left by the function.
 */
function removeFromShop(code: string, files: Record<string, TestFile> = {}, modules: Record<string, string[]> = {}): string {
  const { code: kept, removed } = remove('shop.js', {
    'main.js': { modules: { main: 'await import("./bootstrap.js");' }, dynamic: ['bootstrap.js'] },
    'bootstrap.js': holding(''),
    'shop.js': { code, facade: 'shop', modules: { greeting: 'const greet = () => "welcome";' }, imports: ['bootstrap.js'] },
    ...files
  }, { bootstrap: ['routes'], routes: ['hours'], shop: ['hours', 'greeting'], ...modules });

  expect(removed).toEqual(kept === code ? [] : ['bootstrap.js']);
  return kept;
}

/**
 * Writes the `bootstrap.js` of that application.
 *
 * @param hours - The code of the module it holds of the folder `shop`.
 * @param file - What differs from it.
 * @returns The file.
 */
function holding(hours: string | null, file: TestFile = {}): TestFile {
  return { modules: { hours, routes: 'const enter = async () => { await import("./shop.js"); };', bootstrap: 'await enter();' }, dynamic: ['shop.js'], ...file };
}

describe('removeLoaderImports()', () => {
  it('removes from a file loaded on demand the import taking nothing from the one that waits for it, moving nothing else', () => {
    expect(removeFromShop(IMPORT + GREETING)).toBe(REMOVED + GREETING);
    expect(removeFromShop(`import "./bootstrap.js";${GREETING}`)).toBe(' '.repeat(24) + GREETING);
  });

  it('removes it from a file the one loaded on demand leads to', () => {
    const files = (page: TestFile) => ({ 'bootstrap.js': holding('', { dynamic: ['page.js'] }), 'page.js': page });

    expect(removeFromShop(IMPORT + GREETING, files({ imports: ['shop.js'] }))).toBe(REMOVED + GREETING);
    expect(removeFromShop(IMPORT + GREETING, files({ dynamic: ['shop.js'] }))).toBe(REMOVED + GREETING);
    expect(removeFromShop(IMPORT + GREETING, files({}))).toBe(IMPORT + GREETING);
  });

  it('finds the file from the folder of the one importing it', () => {
    const code = 'import { t as isOpen } from "../entry-server.js";\nimport { t as greet } from "./greeting.js";\nexport { greet };\n';

    expect(remove('assets/shop.js', {
      'entry-server.js': { modules: { hours: '', start: 'const { greet } = await import("./assets/shop.js");' }, dynamic: ['assets/shop.js'] },
      'assets/greeting.js': { modules: { greeting: '' } },
      'assets/shop.js': { code, facade: 'shop', imports: ['entry-server.js', 'assets/greeting.js'] }
    }, { shop: ['hours', 'greeting'] })).toEqual({ code: `${' '.repeat(49)}\nimport { t as greet } from "./greeting.js";\nexport { greet };\n`, removed: ['entry-server.js'] });
  });

  it('tells a name imported from the variable of a function', () => {
    const parameter = '\nconst labels = { isOpen: "welcome" };\nconst greet = isOpen => isOpen ? labels.isOpen : "closed";\nexport { greet };\n';

    expect(removeFromShop(IMPORT + parameter)).toBe(REMOVED + parameter);
  });

  it('leaves a text written like the import, and the lines of an import written on several', () => {
    const text = '\nconst sample = `\nimport { t as isOpen } from "./bootstrap.js";\n`;\nexport { sample };\n';

    expect(removeFromShop(IMPORT + text)).toBe(REMOVED + text);
    expect(removeFromShop(`import {\n  t as isOpen\n} from "./bootstrap.js";${GREETING}`)).toBe(`${' '.repeat(8)}\n${' '.repeat(13)}\n${' '.repeat(24)}${GREETING}`);
  });

  it('keeps an import whose names are read, even where nobody uses what is read, or exported again', () => {
    for (const body of [
      'const greet = () => isOpen() ? "welcome" : "closed";\nexport { greet };',
      'const greet = () => isOpen ? "welcome" : "welcome";\nexport { greet };',
      'const greet = (_isOpen, name) => console.log(name);\ngreet(isOpen, "shop");',
      'class Shop { #isOpen = isOpen; }\nconst greet = () => new Shop();\nexport { greet };',
      'export { isOpen };'
    ]) {
      expect(removeFromShop(`${IMPORT}\n${body}\n`)).toBe(`${IMPORT}\n${body}\n`);
    }
  });

  it('keeps the import of a file when neither it nor what it imports ever waits', () => {
    const files = (routes: string, bootstrap: string): Record<string, TestFile> => ({ 'bootstrap.js': { modules: { bootstrap }, imports: ['routes.js'], dynamic: ['shop.js'] }, 'routes.js': { modules: { routes } } });

    expect(removeFromShop(IMPORT + GREETING, files('class Guard { async enter() { await enter(); } }', 'enter().then(() => console.log("await"));'))).toBe(IMPORT + GREETING);
    expect(removeFromShop(IMPORT + GREETING, files('await enter();', ''))).toBe(REMOVED + GREETING);
  });

  it('keeps the import of a file that waits without loading this one: it never waits for it', () => {
    expect(removeFromShop(IMPORT + GREETING, { 'bootstrap.js': holding('', { dynamic: ['about.js'] }) })).toBe(IMPORT + GREETING);
    expect(removeFromShop(IMPORT + GREETING, { 'bootstrap.js': holding('', { dynamic: [], imports: ['routes.js'] }), 'routes.js': { dynamic: ['shop.js'] } })).toBe(REMOVED + GREETING);
  });

  it('sees every way of waiting at the top level of a module', () => {
    const waiting = (bootstrap: string) => ({ 'bootstrap.js': { modules: { hours: null, routes: '', '\0rolldown/runtime.js': '', bootstrap }, dynamic: ['shop.js'] } });

    for (const start of ['await (enter());', 'for await (const page of pages()) { show(page); }', 'if (home) { try { show(await enter()); } catch {} }', 'const page = { ...await enter() };']) {
      expect(removeFromShop(IMPORT + GREETING, waiting(start))).toBe(REMOVED + GREETING);
    }

    expect(removeFromShop(IMPORT + GREETING, waiting('for (const page of pages()) { page.show = async () => { for await (const part of page) { await part; } }; }'))).toBe(IMPORT + GREETING);
  });

  it('keeps the import of a file needing a module the other one holds that does something, directly or not', () => {
    const code = IMPORT + GREETING;

    expect(removeFromShop(code, { 'bootstrap.js': holding(ELEMENT) })).toBe(code);
    expect(removeFromShop(code, { 'bootstrap.js': holding(ELEMENT) }, { shop: ['greeting'], greeting: ['\0clock', 'clock'], clock: ['hours', 'greeting'] })).toBe(code);
    expect(removeFromShop(code, { 'bootstrap.js': holding(ELEMENT) }, { shop: ['greeting'] })).toBe(REMOVED + GREETING);
    // A file made for no module, which others share
    expect(removeFromShop(code, { 'bootstrap.js': holding(ELEMENT), 'shop.js': { code, modules: { greeting: '' }, imports: ['bootstrap.js'] } })).toBe(REMOVED + GREETING);
    // The one waiting has not ended
    expect(removeFromShop(code, {}, { shop: ['bootstrap'] })).toBe(code);
    // What the minifier cannot read may do something
    expect(removeFromShop(code, { 'bootstrap.js': holding('const hours = <p>;') })).toBe(code);
    // A stylesheet leaves no code in the file
    expect(removeFromShop(code, { 'bootstrap.js': { modules: { 'hours.css': null, hours: '', bootstrap: 'await enter();' }, dynamic: ['shop.js'] } }, { hours: ['hours.css'] })).toBe(code);
    expect(removeFromShop(code, {}, { hours: ['hours.css'] })).toBe(REMOVED + GREETING);
  });

  it('does not count a module only declaring something, out of what others declare too', () => {
    const hours = 'const isOpen = () => true;\nclass Hours extends HTMLElement {}\nconst formats = { hour: format };\nconst toHour = format;\nclass Times extends Dates { close = 18; }';

    expect(removeFromShop(IMPORT + GREETING, { 'bootstrap.js': holding(hours) })).toBe(REMOVED + GREETING);
  });

  it('keeps it too when a file the other one imports holds the module, unless this one leads to that file by an import that stays', () => {
    const code = `${IMPORT}\nimport "./hours.js";${GREETING}`;
    const files = (imports: string[], file: TestFile): Record<string, TestFile> => ({
      'bootstrap.js': { modules: { bootstrap: 'await enter();' }, imports: ['hours.js', 'core.js'], dynamic: ['shop.js'] },
      'core.js': {},
      'hours.js': file,
      'hours-and-more.js': { imports: ['hours.js', 'https://cdn.example/lib.js'] },
      'shop.js': { code, facade: 'shop', imports }
    });

    expect(removeFromShop(code, files(['bootstrap.js'], { modules: { hours: ELEMENT } }))).toBe(code);
    expect(removeFromShop(code, files(['bootstrap.js', 'hours.js'], { modules: { hours: ELEMENT } }))).toBe(code.replace(IMPORT, REMOVED));
    expect(removeFromShop(code, files(['bootstrap.js', 'hours-and-more.js'], { modules: { hours: ELEMENT } }))).toBe(code.replace(IMPORT, REMOVED));
    // It waits for something else
    expect(removeFromShop(code, files(['bootstrap.js', 'hours.js'], { modules: { hours: 'const hours = await fetch("/hours");' } }))).toBe(code.replace(IMPORT, REMOVED));
    // That import may be removed too
    expect(removeFromShop(code, files(['bootstrap.js', 'hours.js'], { modules: { hours: `${ELEMENT}\nawait enter();` }, dynamic: ['shop.js'] }))).toBe(code);
  });

  it('keeps it when this one needs a module left out of the build, as a package of a server, that the other one loads', () => {
    const files = { 'bootstrap.js': holding('', { imports: ['clock-polyfill'] }) };

    expect(removeFromShop(IMPORT + GREETING, files, { hours: ['clock-polyfill'] })).toBe(IMPORT + GREETING);
    expect(removeFromShop(IMPORT + GREETING, files)).toBe(REMOVED + GREETING);
    expect(removeFromShop(IMPORT + GREETING, { ...files, 'shop.js': { code: IMPORT + GREETING, facade: 'shop', imports: ['bootstrap.js', 'clock-polyfill'] } }, { hours: ['clock-polyfill'] })).toBe(REMOVED + GREETING);
  });

  it('keeps the import of a file importing itself through others: which one runs first depends on the one loaded first', () => {
    const routes = (imports: string[]): Record<string, TestFile> => ({ 'bootstrap.js': holding('', { imports: ['routes.js'] }), 'routes.js': { imports } });

    expect(removeFromShop(IMPORT + GREETING, routes(['bootstrap.js']))).toBe(IMPORT + GREETING);
    expect(removeFromShop(IMPORT + GREETING, routes([]))).toBe(REMOVED + GREETING);
  });

  it('leaves the import() and the imports of what is out of the build', () => {
    const code = 'import { html } from "lib";\nimport "https://cdn.example/lib.js";\nconst load = () => import("./bootstrap.js");\nexport { html, load };\n';

    expect(removeFromShop(code)).toBe(code);
  });

  it('leaves a code the minifier cannot read', () => {
    const code = `${IMPORT}\nconst greet = () => <p>{isOpen()}</p>;\nexport { greet };\n`;

    expect(removeFromShop(code)).toBe(code);
  });

  it('looks once in a build for what waits in a file', () => {
    const read = vi.fn(() => '');
    const chunk = (fileName: string, imports: string[]) => ({ fileName, imports, dynamicImports: [], facadeModuleId: null, moduleIds: [fileName], modules: { [fileName]: { get code() { return read(); } } } });
    const chunks = { 'core.js': chunk('core.js', []), 'shop.js': chunk('shop.js', ['core.js']), 'news.js': chunk('news.js', ['core.js']) } as unknown as Record<string, Rolldown.RenderedChunk>;
    const run = (name: string) => removeLoaderImports({ getModuleInfo: () => null }, 'import "./core.js";', chunks[name], chunks).code;

    expect([run('shop.js'), run('news.js')]).toEqual(['import "./core.js";', 'import "./core.js";']);
    expect(read).toHaveBeenCalledOnce();
  });
});
