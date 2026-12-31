import type { Rolldown } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import { removeLoaderImports } from './loader-imports.utils';

/**
 * A file of a build: the modules it holds with their code, `null` for one only exporting what others declare, what it
 * imports and what it loads on demand.
 */
type TestFile = { code?: string, facade?: string, modules?: Record<string, string | null>, imports?: string[], dynamic?: string[], entry?: boolean };

/**
 * What a module imports, statically and on demand.
 */
type TestModule = { imports?: string[], dynamic?: string[] };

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
 * Runs the function on every file of a build.
 *
 * @param files - The files by their names, the first one an entry.
 * @param modules - What the modules import, by their names: nothing for the others.
 * @returns The code of each file left by the function.
 */
function remove(files: Record<string, TestFile>, modules: Record<string, TestModule>): Record<string, string> {
  const chunks = Object.fromEntries(Object.entries(files).map(([fileName, { dynamic = [], entry, facade, imports = [], modules: held = {} }], i) => [fileName, {
    fileName, imports, dynamicImports: dynamic, isEntry: entry ?? !i, facadeModuleId: facade ?? null, moduleIds: Object.keys(held), modules: Object.fromEntries(Object.entries(held).map(([id, code]) => [id, { code }]))
  }])) as unknown as Record<string, Rolldown.RenderedChunk>;
  const context = {
    getModuleInfo: (id: string) => id.startsWith('\0') ? null : { dynamicallyImportedIds: modules[id]?.dynamic ?? [], importedIds: modules[id]?.imports ?? [] }
  } as unknown as Parameters<typeof removeLoaderImports>[0];

  return Object.fromEntries(Object.entries(files).map(([fileName, { code = '' }]) => [fileName, removeLoaderImports(context, code, chunks[fileName], chunks)]));
}

/**
 * Runs the function on an application whose `bootstrap.js` waits for a part of the folder `shop`, holding the module of
 * another part of it.
 *
 * @param code - The code of `shop.js`.
 * @param files - The files differing from the ones of that application.
 * @param modules - The modules differing from its ones.
 * @returns The code of `shop.js` left by the function.
 */
function removeFromShop(code: string, files: Record<string, TestFile> = {}, modules: Record<string, TestModule> = {}): string {
  return remove({
    'main.js': { modules: { main: 'await import("./bootstrap.js");' }, dynamic: ['bootstrap.js'] },
    'bootstrap.js': { modules: { hours: ELEMENT, routes: 'const enter = async () => { await import("./shop.js"); };', bootstrap: 'await enter();' }, dynamic: ['shop.js'] },
    'shop.js': { code, facade: 'shop', modules: { greeting: 'const greet = () => "welcome";' }, imports: ['bootstrap.js'] },
    ...files
  }, {
    main: { dynamic: ['bootstrap'] },
    bootstrap: { imports: ['routes'] },
    routes: { imports: ['hours'], dynamic: ['shop'] },
    shop: { imports: ['hours', 'greeting'] },
    ...modules
  })['shop.js'];
}

describe('removeLoaderImports()', () => {
  it('removes from a file loaded on demand the import taking nothing from the one that waits for it, moving nothing else', () => {
    expect(removeFromShop(IMPORT + GREETING)).toBe(REMOVED + GREETING);
    expect(removeFromShop(`import "./bootstrap.js";${GREETING}`)).toBe(' '.repeat(24) + GREETING);
  });

  it('removes it from a file the one loaded on demand leads to', () => {
    const load = { 'bootstrap.js': { modules: { hours: ELEMENT, routes: '', bootstrap: 'await enter();' }, dynamic: ['page.js'] } };

    expect(removeFromShop(IMPORT + GREETING, { ...load, 'page.js': { imports: ['shop.js'] } })).toBe(REMOVED + GREETING);
    expect(removeFromShop(IMPORT + GREETING, { ...load, 'page.js': { dynamic: ['shop.js'] } })).toBe(REMOVED + GREETING);
  });

  it('finds the file from the folder of the one importing it', () => {
    const code = 'import { t as isOpen } from "../entry-server.js";\nimport { t as greet } from "./greeting.js";\nexport { greet };\n';

    expect(remove({
      'entry-server.js': { modules: { hours: ELEMENT, start: 'const { greet } = await import("./assets/shop.js");' }, dynamic: ['assets/shop.js'] },
      'assets/greeting.js': { modules: { greeting: '' } },
      'assets/shop.js': { code, facade: 'shop', imports: ['entry-server.js', 'assets/greeting.js'] }
    }, { start: { imports: ['hours'], dynamic: ['shop'] }, shop: { imports: ['hours', 'greeting'] } })['assets/shop.js']).toBe(`${' '.repeat(49)}\nimport { t as greet } from "./greeting.js";\nexport { greet };\n`);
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

  it('keeps an import whose names are read or exported again', () => {
    const read = `${IMPORT}\nconst greet = () => isOpen() ? "welcome" : "closed";\nexport { greet };\n`;
    const exported = `${IMPORT}${GREETING}export { isOpen };\n`;

    expect(removeFromShop(read)).toBe(read);
    expect(removeFromShop(exported)).toBe(exported);
  });

  it('keeps the import of a file that never waits, nor what it imports', () => {
    const files = (routes: string, bootstrap: string): Record<string, TestFile> => ({ 'bootstrap.js': { modules: { bootstrap }, imports: ['routes.js'], dynamic: ['shop.js'] }, 'routes.js': { modules: { routes } } });

    expect(removeFromShop(IMPORT + GREETING, files('class Guard { async enter() { await enter(); } }', 'enter().then(() => console.log("await"));'))).toBe(IMPORT + GREETING);
    expect(removeFromShop(IMPORT + GREETING, files('await enter();', ''))).toBe(REMOVED + GREETING);
  });

  it('sees every way of waiting at the top level of a module', () => {
    const waiting = (bootstrap: string) => ({ 'bootstrap.js': { modules: { hours: null, routes: '', '\0rolldown/runtime.js': '', bootstrap }, dynamic: ['shop.js'] } });

    for (const start of ['await (enter());', 'for await (const page of pages()) { show(page); }', 'if (home) { try { show(await enter()); } catch {} }', 'const page = { ...await enter() };']) {
      expect(removeFromShop(IMPORT + GREETING, waiting(start))).toBe(REMOVED + GREETING);
    }

    expect(removeFromShop(IMPORT + GREETING, waiting('for (const page of pages()) { page.show = async () => { for await (const part of page) { await part; } }; }'))).toBe(IMPORT + GREETING);
  });

  it('keeps the import of a file needing something the other one has still to run, directly or not', () => {
    const code = IMPORT + GREETING;
    const files = (hours: string) => ({ 'bootstrap.js': { modules: { routes: '', bootstrap: 'await enter();', hours }, dynamic: ['shop.js'] } });

    expect(removeFromShop(code, files(ELEMENT))).toBe(code);
    expect(removeFromShop(code, files(ELEMENT), { shop: { imports: ['greeting'] }, greeting: { imports: ['\0clock', 'clock'] }, clock: { imports: ['hours', 'greeting'] } })).toBe(code);
    // The one waiting has not ended either
    expect(removeFromShop(code, {}, { shop: { imports: ['bootstrap'] } })).toBe(code);
    expect(removeFromShop(code, files(ELEMENT), { shop: { imports: ['greeting'] } })).toBe(REMOVED + GREETING);
    // What a module doing nothing by itself declares is not read
    expect(removeFromShop(code, files('const isOpen = () => true;\nclass Hours extends HTMLElement {}'))).toBe(REMOVED + GREETING);
  });

  it('counts as run what the other one ran before it could load anything, whatever it waited for', () => {
    const start = (bootstrap: string) => ({ 'bootstrap.js': { modules: { config: 'await fetch("/config");', hours: ELEMENT, routes: '', bootstrap }, dynamic: ['shop.js'] } });

    expect(removeFromShop(IMPORT + GREETING, start('await enter();'))).toBe(REMOVED + GREETING);
    // It does not wait again: it has ended
    expect(removeFromShop(IMPORT + GREETING, start('void enter();'), { shop: { imports: ['bootstrap'] } })).toBe(REMOVED + GREETING);
  });

  it('keeps the import of a file loaded without the other one too, which defines an element this one renders', () => {
    const code = IMPORT + GREETING;
    // Loaded by the entry, by a file the other one imports, itself an entry
    const ways: Record<string, TestFile>[] = [
      { 'main.js': { modules: { main: '' }, dynamic: ['bootstrap.js', 'shop.js'] } },
      { 'main.js': { modules: { main: '' }, imports: ['shared.js', 'https://cdn.example/lib.js'], dynamic: ['bootstrap.js'] }, 'shared.js': { dynamic: ['shop.js'] } },
      { 'shop.js': { code, entry: true, facade: 'shop', imports: ['bootstrap.js'] } }
    ];

    for (const files of ways) {
      expect(removeFromShop(code, files)).toBe(code);
      expect(removeFromShop(code, files, { shop: { imports: ['greeting'] } })).toBe(REMOVED + GREETING);
    }
  });

  it('keeps it too when a file the other one imports defines the element, unless this one imports that file', () => {
    const code = `${IMPORT}\nimport "./hours.js";${GREETING}`;
    const files = (imports: string[], hours: string): Record<string, TestFile> => ({
      'main.js': { modules: { main: '' }, dynamic: ['bootstrap.js', 'shop.js'] },
      'bootstrap.js': { modules: { bootstrap: 'await enter();' }, imports: ['hours.js', 'https://cdn.example/lib.js'] },
      'hours.js': { modules: { hours } },
      'shop.js': { code, facade: 'shop', imports }
    });

    expect(removeFromShop(code, files(['bootstrap.js'], ELEMENT))).toBe(code);
    expect(removeFromShop(code, files(['bootstrap.js', 'hours.js'], ELEMENT))).toBe(code.replace(IMPORT, REMOVED));
    // That import may be removed too
    expect(removeFromShop(code, files(['bootstrap.js', 'hours.js'], `${ELEMENT}\nawait enter();`))).toBe(code);
  });

  it('leaves the import() and the imports of what is out of the build', () => {
    const code = 'import { html } from "lib";\nimport "https://cdn.example/lib.js";\nconst load = () => import("./bootstrap.js");\nexport { html, load };\n';

    expect(removeFromShop(code)).toBe(code);
  });

  it('looks once in a build for what waits in a file', () => {
    const read = vi.fn(() => '');
    const chunk = (fileName: string, imports: string[]) => ({ fileName, imports, dynamicImports: [], isEntry: true, facadeModuleId: null, moduleIds: [fileName], modules: { [fileName]: { get code() { return read(); } } } });
    const chunks = { 'core.js': chunk('core.js', []), 'shop.js': chunk('shop.js', ['core.js']), 'news.js': chunk('news.js', ['core.js']) } as unknown as Record<string, Rolldown.RenderedChunk>;
    const run = (name: string) => removeLoaderImports({ getModuleInfo: () => null }, 'import "./core.js";', chunks[name], chunks);

    expect([run('shop.js'), run('news.js')]).toEqual(['import "./core.js";', 'import "./core.js";']);
    expect(read).toHaveBeenCalledOnce();
  });
});
