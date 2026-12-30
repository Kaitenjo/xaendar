import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { CompilerOptions } from 'typescript';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { createRegistry, type LoadedCompilerExtensions } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { i18nExtension } from '@xaendar/i18n/compiler';

vi.mock('@xaendar/language-core', async importOriginal => ({
  ...await importOriginal<typeof import('@xaendar/language-core')>(),
  getLanguageService: vi.fn()
}));

import { getLanguageService } from '@xaendar/language-core';
import { createProgram, ModuleKind, ModuleResolutionKind, ScriptTarget } from 'typescript';
import { toPosixPath } from '../path/path.utils';
import { describeStaticComponents, findStaticComponents } from './static-components.utils';

const COMPILER_OPTIONS: CompilerOptions = { target: ScriptTarget.ESNext, module: ModuleKind.ESNext, moduleResolution: ModuleResolutionKind.Bundler, skipLibCheck: true, noEmit: true };

let root: string;
let counter = 0;

beforeAll(() => {
  root = toPosixPath(realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-static-'))));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

/**
 * The source of a component, its template in the file named after it.
 */
const component = (name: string, body = '', header = '', options = ''): string => [
  'import { CustomElement, Property, WebComponent } from \'@xaendar/core\';',
  header,
  `@WebComponent({ selector: 'x-${name}', ${options} templateUrl: './${name}.html' })`,
  `export class ${name} extends CustomElement {`,
  body,
  '}'
].join('\n');

/**
 * Writes a project and analyzes it.
 *
 * @param files - The content of the files, by their path relative to the project.
 * @param ssrEntry - The entry of the server.
 * @param outside - The files outside of the project.
 * @param extensions - The compiler extensions of the project.
 * @param extensionOptions - Their options.
 */
async function analyze(files: Record<string, string>, ssrEntry = 'entry-server', outside: readonly string[] = [], extensions?: LoadedCompilerExtensions, extensionOptions?: Readonly<Record<string, unknown>>, i18nRuntime?: XaendarPluginState['i18nRuntime']) {
  const dir = `${root}/case-${counter++}`;
  const fileNames = new Array<string>();
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(`${dir}/${path}`), { recursive: true });
    writeFileSync(`${dir}/${path}`, content);
    if (path.endsWith('.ts') && !outside.includes(path)) {
      fileNames.push(`${dir}/${path}`);
    }
  }

  vi.mocked(getLanguageService).mockReturnValue({ getProgram: () => createProgram(fileNames, COMPILER_OPTIONS) } as never);
  const logInfo = vi.fn();
  const state = {
    compilerOptions: COMPILER_OPTIONS,
    projectFileNames: fileNames,
    root: dir,
    ssr: { entry: ssrEntry },
    extensions,
    extensionOptions,
    i18nRuntime,
    host: { readFile: (path: string) => { try { return readFileSync(path, 'utf8'); } catch { return undefined; } } },
    logInfo
  } as unknown as XaendarPluginState;
  return { dir, result: await findStaticComponents(state) };
}

/**
 * A template importing components, by the names of their classes.
 */
const importing = (...names: string[]): string => names.map(name => `@import { ${name} } from './${name}.xd.component.ts'`).join('\n');

describe('findStaticComponents', () => {
  it('finds the components without logic, compiling their module to the modules they render', async () => {
    const { dir, result } = await analyze({
      'root.xd.component.ts': component('root'),
      'root.html': `${importing('card')}\n<x-card />`,
      'card.xd.component.ts': component('card'),
      'card.html': '<p>card</p>'
    });

    expect(result.statics).toEqual(['x-root', 'x-card']);
    expect(result.interactive.size).toBe(0);
    expect(result.modules).toEqual(new Map([[`${dir}/root.xd.component.ts`, [`${dir}/card.xd.component.ts`]], [`${dir}/card.xd.component.ts`, []]]));
    expect(result.islands.size).toBe(0);
  });

  it('reads a customized built-in element without a template as a component rendering nothing, static or not by its code', async () => {
    const builtIn = (name: string, body = ''): string => [
      'import { customElementOf, WebComponent } from \'@xaendar/core\';',
      `@WebComponent({ selector: 'x-${name}', extends: 'button' })`,
      `export class ${name} extends customElementOf(HTMLButtonElement) {`,
      body,
      '}'
    ].join('\n');
    const { dir, result } = await analyze({
      'root.xd.component.ts': component('root'),
      'root.html': `${importing('copy', 'paste')}\n<button is="x-copy"></button><button is="x-paste"></button>`,
      'copy.xd.component.ts': builtIn('copy'),
      'paste.xd.component.ts': builtIn('paste', 'public onInit(): void { }')
    });

    expect(result.statics).toEqual(['x-root', 'x-copy']);
    expect(result.interactive).toEqual(new Map([['x-paste', 'declares onInit']]));
    expect(result.islands).toEqual(new Map([[`${dir}/root.html`, new Set(['x-paste'])]]));
  });

  it('imports a module once, whatever the components rendering it', async () => {
    const { dir, result } = await analyze({
      'root.xd.component.ts': component('root'),
      'root.html': `${importing('twin')}\n<x-twin />\n<x-twin />`,
      'twin.xd.component.ts': component('twin'),
      'twin.html': ''
    });

    expect(result.modules.get(`${dir}/root.xd.component.ts`)).toEqual([`${dir}/twin.xd.component.ts`]);
  });

  it('keeps a component with logic in its class, in its template or in its module', async () => {
    const { result } = await analyze({
      'klass.xd.component.ts': component('klass', 'public onInit(): void { }'),
      'klass.html': '',
      'view.xd.component.ts': component('view'),
      'view.html': '<p (click)="a()"></p>',
      'polyfilled.xd.component.ts': component('polyfilled', '', 'import \'./polyfill\';'),
      'polyfilled.html': ''
    });

    expect(result.interactive).toEqual(new Map([
      ['x-klass', 'declares onInit'],
      ['x-view', 'listens to (click)'],
      ['x-polyfilled', 'imports \'./polyfill\' for its effects']
    ]));
    expect(result.modules.size).toBe(0);
  });

  it('keeps a component whose module the code reads something from, with what it renders, unless the code is the server or a spec', async () => {
    const { result } = await analyze({
      'used.xd.component.ts': component('used'),
      'used.html': `${importing('leaf')}\n<x-leaf />`,
      'free.xd.component.ts': component('free'),
      'free.html': `${importing('stone')}\n<x-stone />`,
      'leaf.xd.component.ts': component('leaf'),
      'leaf.html': '',
      'stone.xd.component.ts': component('stone'),
      'stone.html': '',
      'bootstrap.ts': 'import \'./free.xd.component\';\nimport { used } from \'./used.xd.component\';\nconsole.log(used);',
      'entry-server.ts': 'const { free } = await import(\'./free.xd.component\');\nexport { free };',
      'free.spec.ts': 'import { free } from \'./free.xd.component\';\nconsole.log(free);'
    });

    expect(result.statics).toEqual(['x-free', 'x-stone']);
    expect(result.interactive).toEqual(new Map([
      ['x-used', 'its module is imported by code'],
      ['x-leaf', '<x-used> may create it in the browser']
    ]));
  });

  it('accepts an absolute entry of the server, and one with its extension', async () => {
    const dir = `${root}/case-${counter}`;
    const { result } = await analyze({
      'free.xd.component.ts': component('free'),
      'free.html': '',
      'entry-server.ts': 'export { free } from \'./free.xd.component\';'
    }, `${dir}/entry-server.ts`);

    expect(result.statics).toEqual(['x-free']);
  });

  it('keeps a component an interactive one binds to a signal, not one it binds to a value', async () => {
    const { result } = await analyze({
      'root.xd.component.ts': component('root', 'public a(): string { return \'\'; }\npublic onInit(): void { }'),
      'root.html': `${importing('bound', 'fixed')}\n<x-bound label="{ a() }" /><x-fixed label="a" />`,
      'bound.xd.component.ts': component('bound', '@Property(\'\') public accessor label!: () => string;'),
      'bound.html': '{ label() }',
      'fixed.xd.component.ts': component('fixed', '@Property(\'\') public accessor label!: () => string;'),
      'fixed.html': '{ label() }'
    });

    expect(result.statics).toEqual(['x-fixed']);
    expect(result.interactive.get('x-bound')).toBe('<x-root> binds a signal to one of its inputs');
  });

  it('keeps a component an interactive one renders in a block the browser renders again, and what it renders in turn', async () => {
    const { result } = await analyze({
      'root.xd.component.ts': component('root', 'public onInit(): void { }'),
      'root.html': `${importing('page')}\n@if (open()) { <x-page /> }`,
      'page.xd.component.ts': component('page'),
      'page.html': `${importing('widget')}\n<x-widget />`,
      'widget.xd.component.ts': component('widget', 'public onInit(): void { }'),
      'widget.html': `${importing('chip')}\n<x-chip label="a" />`,
      'chip.xd.component.ts': component('chip', '@Property(\'\') public accessor label!: () => string;'),
      'chip.html': '{ label() }'
    });

    expect(result.statics).toEqual([]);
    expect(result.interactive).toEqual(new Map([
      ['x-root', 'declares onInit'],
      ['x-page', '<x-root> may create it in the browser'],
      ['x-widget', 'declares onInit'],
      ['x-chip', '<x-widget> may create it in the browser']
    ]));
  });

  it('lets a static component render an interactive one, whose inputs can be written into the HTML', async () => {
    const { dir, result } = await analyze({
      'root.xd.component.ts': component('root', '@Property(0) public accessor size!: () => number;'),
      'root.html': `${importing('counter')}\n<x-counter start="{ size() }" />`,
      'counter.xd.component.ts': component('counter', '@Property(0) public accessor start!: () => number;\npublic onInit(): void { }'),
      'counter.html': '{ start() }'
    });

    expect(result.statics).toEqual(['x-root']);
    expect(result.islands).toEqual(new Map([[`${dir}/root.html`, new Set(['x-counter'])]]));
    expect(result.modules.get(`${dir}/root.xd.component.ts`)).toEqual([`${dir}/counter.xd.component.ts`]);
  });

  it('keeps a static component passing an input that cannot be written into the HTML to an interactive one', async () => {
    const { result } = await analyze({
      'root.xd.component.ts': component('root', 'public format = (): number => 1;'),
      'root.html': `${importing('button')}\n<x-button start="{ format }" />`,
      'button.xd.component.ts': component('button', '@Property(undefined) public accessor start!: () => () => number;\npublic onInit(): void { }'),
      'button.html': ''
    });

    expect(result.statics).toEqual([]);
    expect(result.interactive.get('x-root')).toBe('passes to <x-button> the input start, which cannot be written into the HTML');
  });

  it('lets a static component pass anything to a static one', async () => {
    const { result } = await analyze({
      'root.xd.component.ts': component('root', 'public format = (): number => 1;'),
      'root.html': `${importing('tile')}\n<x-tile start="{ format }" />`,
      'tile.xd.component.ts': component('tile', '@Property(undefined) public accessor start!: () => () => number;'),
      'tile.html': ''
    });

    expect(result.statics).toEqual(['x-root', 'x-tile']);
  });

  it('ignores what a @placeholder renders, which the browser removes', async () => {
    const { result } = await analyze({
      'root.xd.component.ts': component('root'),
      'root.html': `${importing('spinner')}\n@client { } @placeholder { <x-spinner /> }`,
      'spinner.xd.component.ts': component('spinner'),
      'spinner.html': ''
    });

    expect(result.statics).toEqual(['x-spinner']);
  });

  it('keeps together the components sharing a module or a template', async () => {
    const { result } = await analyze({
      'pair.xd.component.ts': `${component('one')}\n@WebComponent({ selector: 'x-two', templateUrl: './two.html' })\nexport class two extends CustomElement { public onInit(): void { } }`,
      'one.html': '',
      'two.html': '',
      'shared.xd.component.ts': `${component('three', '', '', '').replace('./three.html', './four.html')}`,
      'four.xd.component.ts': component('four', 'public onInit(): void { }'),
      'four.html': ''
    });

    expect(result.statics).toEqual([]);
    expect(result.interactive.get('x-one')).toBe('shares its module or its template with <x-two>');
    expect(result.interactive.get('x-three')).toBe('shares its module or its template with <x-four>');
  });

  it('keeps a component rendering one outside of the project, or a template it cannot read', async () => {
    const { result } = await analyze({
      'outer.xd.component.ts': component('outer'),
      'outer.html': '@import { Removed } from \'./removed.xd.component\'\n<x-removed />',
      'removed.xd.component.ts.txt': component('removed'),
      'broken.xd.component.ts': component('broken'),
      'broken.html': '<p>',
      'missing.xd.component.ts': component('missing')
    });

    expect(result.interactive.get('x-outer')).toBe('its template cannot be read');
    expect(result.interactive.get('x-broken')).toBe('its template cannot be read');
    expect(result.interactive.get('x-missing')).toBe('its template cannot be read');
  });

  it('reads the templates written with a compiler extension through its registry, and asks it whether a block needs the browser', async () => {
    const extensions = { extensions: [fakeExtension], registry: createRegistry([fakeExtension]), fingerprint: 'x', sources: [], unlisted: [] } as LoadedCompilerExtensions;
    const files = {
      'plain.xd.component.ts': component('plain'),
      'plain.html': '@shout (\'hi\') { <p>x</p> } @other { y }',
      'reading.xd.component.ts': component('reading', '  name = \'\';'),
      'reading.html': '@shout (name) { <p>x</p> }'
    };

    const without = await analyze(files);
    const { result } = await analyze(files, 'entry-server', [], extensions);

    expect(without.result.interactive.get('x-plain')).toBe('its template cannot be read');
    expect(result.statics).toEqual(['x-plain']);
    expect(result.interactive.has('x-reading')).toBe(true);
  });

  it('reads the templates as the extensions transform them: the text one looks up while the page runs needs the browser', async () => {
    const extensions = { extensions: [i18nExtension], registry: createRegistry([i18nExtension]), fingerprint: 'x', sources: [], unlisted: [] } as LoadedCompilerExtensions;
    const files = {
      'marked.xd.component.ts': component('marked'),
      'marked.html': '<p i18n.title="@@hint" title="Hello">x</p>',
      'content.xd.component.ts': component('content'),
      'content.html': '<p i18n="@@hello">Hello</p>'
    };
    const analyzeWith = async (options: unknown) => (await analyze(files, 'entry-server', [], extensions, { '@xaendar/i18n': options })).result;

    expect((await analyzeWith({ locale: 'it', catalog: { hint: 'Ciao', hello: 'Ciao' } })).statics).toEqual(['x-marked', 'x-content']);

    const runtime = await analyzeWith({ mode: 'runtime', sourceLocale: 'en' });
    expect(runtime.interactive.get('x-marked')).toBe('calls _translate of @xaendar/i18n, which an extension writes and may read a signal');
    expect(runtime.interactive.get('x-content')).toBe('calls _translate of @xaendar/i18n, which an extension writes and may read a signal');
    expect(runtime.statics).toEqual([]);
  });

  it('keeps a component reading the locale of an application holding every one, in its class, through a module or in its template', async () => {
    const i18n = 'import { formatNumber, msg } from \'@xaendar/i18n\';';
    const files = {
      'getter.xd.component.ts': component('getter', 'public get title(): string { return msg(\'Hello\'); }', i18n),
      'getter.html': '{ title }',
      'through.xd.component.ts': component('through', 'public get price(): string { return toPrice(3); }', 'import { toPrice } from \'./price\';'),
      'through.html': '{ price }',
      'price.ts': `${i18n}\nexport const toPrice = (value: number) => formatNumber(value);`,
      'template.xd.component.ts': component('template'),
      'template.html': '@import { formatNumber } from \'@xaendar/i18n\'\n{ formatNumber(3) }',
      'helper.xd.component.ts': component('helper'),
      'helper.html': '@import { toPrice } from \'./price\'\n{ toPrice(3) }',
      'plain.xd.component.ts': component('plain', 'public get year(): number { return thisYear(); }', 'import { thisYear } from \'./year\';'),
      'plain.html': '@import { thisYear } from \'./year\'\n{ year }{ thisYear() }',
      'year.ts': 'export const thisYear = (): number => 2030;',
      'node_modules/@xaendar/i18n/index.d.ts': 'export declare function formatNumber(value: number): string;'
    };
    const outside = ['node_modules/@xaendar/i18n/index.d.ts'];
    const all = ['x-getter', 'x-through', 'x-template', 'x-helper', 'x-plain'];

    expect((await analyze(files, 'entry-server', outside)).result.statics).toEqual(all);

    const { result } = await analyze(files, 'entry-server', outside, undefined, undefined, {} as XaendarPluginState['i18nRuntime']);
    const reads = (name: string): string => `reads the locale of the application, through ${name} of @xaendar/i18n`;
    expect(result.statics).toEqual(['x-plain']);
    expect(result.interactive).toEqual(new Map([['x-getter', reads('formatNumber')], ['x-through', reads('formatNumber')], ['x-template', reads('formatNumber')], ['x-helper', reads('formatNumber')]]));
  });

  it('keeps a component rendering a component outside of the project', async () => {
    const { result } = await analyze({
      'root.xd.component.ts': component('root'),
      'root.html': `${importing('stranger')}\n<x-stranger />`,
      'stranger.xd.component.ts': component('stranger'),
      'stranger.html': ''
    }, 'entry-server', ['stranger.xd.component.ts']);

    expect(result.interactive.get('x-root')).toBe('renders <x-stranger>, which is outside of the project');
  });

  it('marks a component rendering a component of the project it could not read', async () => {
    const { result } = await analyze({
      'root.xd.component.ts': component('root'),
      'root.html': `${importing('twice')}\n<x-twice />`,
      'twice.xd.component.ts': component('twice', '@Property(\'\', { alias: \'a\' }) public accessor one!: () => string;\n@Property(\'\', { alias: \'a\' }) public accessor two!: () => string;'),
      'twice.html': ''
    });

    expect(result.interactive.get('x-root')).toBeDefined();
    expect(result.statics).toEqual([]);
  });

  it('keeps the components of a module an interactive template imports a function, a constant or an enum from, not a lazy import nor a static template', async () => {
    const { result } = await analyze({
      'shop.xd.component.ts': component('shop'),
      'shop.html': '@import { toEuros } from \'./price.xd.component.ts\'\n<p (click)="a()">{ toEuros(1) }</p>',
      'price.xd.component.ts': `${component('price')}\nexport function toEuros(cents: number): string { return \`\${cents / 100} €\`; }`,
      'price.html': '',
      'page.xd.component.ts': component('page'),
      'page.html': '@import { RATE } from \'./rate.xd.component.ts\'\n<p>{ RATE }</p>',
      'rate.xd.component.ts': `${component('rate')}\nexport const RATE = 2;`,
      'rate.html': '',
      'later.xd.component.ts': component('later'),
      'later.html': '@import lazy { Unit } from \'./unit.xd.component.ts\'\n<p (click)="a()"></p>',
      'unit.xd.component.ts': `${component('unit')}\nexport enum Unit { Cent }`,
      'unit.html': '',
      'money.ts': 'export const ZERO = 0;'
    });

    expect(result.interactive.get('x-price')).toBe('the template of <x-shop> imports something else from its module');
    expect(result.statics).toEqual(['x-page', 'x-rate', 'x-unit']);
  });

  it('keeps the components of a module declaring a directive, which defines itself when the module is evaluated', async () => {
    const { result } = await analyze({
      'menu.xd.component.ts': component('menu'),
      'menu.html': '@import { TipDirective } from \'./tip.xd.component.ts\'\n<p @@tip (click)="a()"></p>',
      'tip.xd.component.ts': `${component('tip', '', 'import { CustomDirective, Directive } from \'@xaendar/core\';')}\n@Directive({ selector: 'tip' })\nexport class TipDirective extends CustomDirective { }`,
      'tip.html': ''
    });

    expect(result.interactive.get('x-tip')).toBe('declares TipDirective with @Directive');
    expect(result.statics).toEqual([]);
  });

  it('reads no component out of a module without them', async () => {
    const { result } = await analyze({
      'plain.xd.component.ts': 'export const a = 1;',
      'unreadable.xd.component.ts': '@WebComponent({ selector, templateUrl }) export class A { }'
    });

    expect(result.statics).toEqual([]);
    expect(result.interactive.size).toBe(0);
  });

  it('reads a file of the project that cannot be read as an empty one', async () => {
    const state = {
      compilerOptions: COMPILER_OPTIONS,
      projectFileNames: ['/gone.xd.component.ts'],
      root: '/',
      ssr: { entry: 'entry' },
      host: { readFile: () => undefined }
    } as unknown as XaendarPluginState;

    expect((await findStaticComponents(state)).statics).toEqual([]);
  });
});

describe('describeStaticComponents', () => {
  const result = { modules: new Map(), islands: new Map(), statics: ['x-a', 'x-b'], interactive: new Map([['x-c', 'declares onInit']]) };

  it('counts and lists the static components', () => {
    expect(describeStaticComponents(result, false)).toBe('Xaendar: 2 of 3 components are static, left out of the bundle of the browser\n  x-a, x-b');
  });

  it('tells what keeps the others in the bundle, when asked to', () => {
    expect(describeStaticComponents(result, true)).toBe('Xaendar: 2 of 3 components are static, left out of the bundle of the browser\n  x-a, x-b\n  x-c: declares onInit');
  });

  it('lists nothing without static components', () => {
    expect(describeStaticComponents({ ...result, statics: [] }, false)).toBe('Xaendar: 0 of 1 components are static, left out of the bundle of the browser');
  });
});
