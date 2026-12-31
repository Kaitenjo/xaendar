import type { ComponentOrDirectiveMetadata, LibraryManifestDeclaration } from '@xaendar/compiler';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname } from 'node:path';
import { createProgram, flattenDiagnosticMessageText, getPreEmitDiagnostics, JsxEmit, ModuleKind, ModuleResolutionKind, ScriptTarget } from 'typescript';
import { afterEach, describe, expect, it } from 'vitest';
import type { FormField } from '../../types/form-field.type';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryElement } from '../../types/library-element.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { collectLibraryElements, createElementsDeclarations, createElementsModule, createJsxDeclarations, createVueDeclarations, writeElementsModule, writeLibraryElementTypes } from './library-element-types.utils';

/**
 * A component or a directive of a library, with the selector given, and the type parameters given for a generic class.
 */
const metadata = (type: 'component' | 'directive', selector: string, extended?: string, typeParameters?: Array<{ name: string; hasDefault: boolean }>) => ({ type, selector, extends: extended, typeParameters }) as unknown as ComponentOrDirectiveMetadata;

/**
 * What the build reads of a library declaring the components and directives given, its entry the one given.
 */
const analysisOf = (declarations: Array<[string, ComponentOrDirectiveMetadata]>, entry = 'public-api'): LibraryAnalysis => ({
  base: '/lib/src',
  entry,
  entries: {},
  secondaryEntries: {},
  reExports: [],
  modules: new Map(),
  exports: {},
  declarations: new Map(declarations),
  selectors: [],
  entrySideEffects: false
});

const ELEMENTS = collectLibraryElements(analysisOf([
  ['tile/tile#Card', metadata('component', 'ui-tile')],
  ['card/card#Card', metadata('component', 'ui-card')]
]))!;

const GENERIC_ELEMENTS = collectLibraryElements(analysisOf([
  ['table/table#Table', metadata('component', 'ui-table', undefined, [{ name: 'Item', hasDefault: false }, { name: 'Key', hasDefault: false }, { name: 'Other', hasDefault: true }])],
  ['list/list#List', metadata('component', 'ui-list', undefined, [{ name: 'Item', hasDefault: false }])],
  ['grid/grid#Grid', metadata('component', 'ui-grid', undefined, [{ name: 'Item', hasDefault: true }])]
]))!;

/**
 * The fields of a form among the elements: a card with an input `name` and a member `form`.
 */
const FORM_FIELDS: ReadonlyMap<string, FormField> = new Map([['ui-card', { attributes: ['disabled', 'form'], members: ['form'] }]]);

/**
 * The inputs and the events the manifest of a library describes for some of its elements, by tag.
 */
type ElementBindings = Readonly<Record<string, Pick<LibraryManifestDeclaration, 'inputs' | 'events'>>>;

/**
 * The elements as the manifest of their library describes them, without inputs nor events when none are given.
 */
const declarationsOf = (elements: readonly LibraryElement[], bindings: ElementBindings = {}): Record<string, LibraryManifestDeclaration> =>
  Object.fromEntries(elements.map(({ module, className, selector }) => [`${module}#${className}`, (bindings[selector] ?? { inputs: [], events: [] }) as unknown as LibraryManifestDeclaration]));

/**
 * The bindings of `ui-field`, an input and an output of its class, and the ones a host directive of a generic class exposes,
 * and the ones of `ui-note`, whose input `heading` is required, bound as `title` in the templates of Xaendar.
 */
const FIELD_BINDINGS: ElementBindings = {
  'ui-field': {
    inputs: [
      { name: 'value', type: 'ReturnType<import(\'./field\').Field[\'value\']>' },
      { name: 'hint', property: 'text', exposed: true, type: '(import(\'./tip/tip\').Tip<Item, Key>[\'text\'] extends import(\'@xaendar/core\').InputSignal<any, infer Incoming> ? Incoming : never)' },
      { name: 'aria-place', property: 'place', exposed: true, type: 'any' },
      { name: 'hint-size', property: 'size', exposed: true, type: 'number' }
    ],
    events: [
      { name: 'closed', type: '(import(\'./field\').Field[\'closed\'] extends import(\'@xaendar/core\').Output<infer Value> ? Value : never)' },
      { name: 'shown', exposed: true, type: '(import(\'./tip/tip\').Tip<Item, Key>[\'shown\'] extends import(\'@xaendar/core\').Output<infer Value> ? Value : never)' },
      { name: 'opened', exposed: true, type: 'void' },
      { name: 'hint-moved', exposed: true, type: 'number' }
    ]
  },
  'ui-note': {
    inputs: [
      { name: 'title', property: 'heading', required: true, type: 'ReturnType<import(\'./note\').Note[\'heading\']>' },
      { name: 'tone', type: 'ReturnType<import(\'./note\').Note[\'tone\']>' }
    ],
    events: []
  }
};

/**
 * The packages the declarations import, with what they read of them: an event of an element replaces the native one of its
 * name, as in the `ElementEventMap` of the core.
 */
const PACKAGES: Readonly<Record<string, string>> = {
  '@xaendar/core': `export type ElementEventMap<Element> = Element extends { events: infer Events } ? Omit<HTMLElementEventMap, keyof Events> & { [Name in keyof Events]: CustomEvent<Events[Name]> } : HTMLElementEventMap;
export type ElementProperties<Element> = Element extends { inputs: infer Inputs } ? Partial<Inputs> : {};
export interface InputSignal<Read = unknown, Value = Read> { (): Read; set(value: Value): void; }
export interface Output<Value> { emit(value: Value): void; }`,
  react: `export interface HTMLAttributes<Element> { id?: string; onChange?: (event: Event) => void; onChangeCapture?: (event: Event) => void; onKeyDown?: (event: Event) => void; onInput?: (event: Event) => void; }
export type DetailedHTMLProps<Props, Element> = Props & { key?: string };
export namespace JSX { interface IntrinsicElements {} }`,
  'react/jsx-runtime': 'export { JSX } from \'react\';',
  vue: `export interface HTMLAttributes { id?: string; onChange?: (event: Event) => void; onInput?: (event: Event) => void; onKeydown?: (event: Event) => void; }
export interface PublicProps { key?: string; }
export interface GlobalComponents {}`
};

/**
 * Type-checks a module of an application against the declarations of a library with a field, `ui-field`, that has the
 * input `value`, the outputs `change`, `input`, `keyDown` and `closed`, a member `form`, and what a directive exposes on it
 * (see {@link FIELD_BINDINGS}), and with `ui-note`.
 *
 * @param name - The name of the module.
 * @param content - Its content.
 * @returns The errors, each one with its line.
 */
function check(name: string, content: string): string[] {
  const root = outDir = toPosixPath(realpathSync.native(mkdtempSync(`${tmpdir()}/xaendar-element-types-`)));
  const fields = new Map<string, FormField>([['ui-field', { attributes: ['disabled', 'name', 'form'], members: ['form'] }]]);
  const elements = collectLibraryElements(analysisOf([['field#Field', metadata('component', 'ui-field')], ['note#Note', metadata('component', 'ui-note')]]))!;
  const files: Record<string, string> = {
    'field.d.ts': 'export declare class Field extends HTMLElement { inputs: { value: string }; events: { change: string; input: string; keyDown: number; closed: boolean }; }',
    'note.d.ts': 'import type { InputSignal } from \'@xaendar/core\';\nexport declare class Note extends HTMLElement { inputs: { heading: string | undefined; tone: string }; heading: InputSignal<string | undefined>; }',
    'tip/tip.d.ts': 'import type { InputSignal, Output } from \'@xaendar/core\';\nexport declare class Tip<Item, Key> { text: InputSignal<string, string | number>; shown: Output<string>; item: Item; key: Key; }',
    'jsx.d.ts': createJsxDeclarations(elements, fields, declarationsOf(elements, FIELD_BINDINGS)),
    'vue.d.ts': createVueDeclarations(elements, fields, declarationsOf(elements, FIELD_BINDINGS)),
    [name]: content
  };
  for (const [path, text] of Object.entries(PACKAGES)) {
    files[`node_modules/${path}/index.d.ts`] = text;
  }

  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(`${root}/${path}`), { recursive: true });
    writeFileSync(`${root}/${path}`, text);
  }

  const program = createProgram([`${root}/${name}`], { strict: true, noEmit: true, target: ScriptTarget.ESNext, module: ModuleKind.ESNext, moduleResolution: ModuleResolutionKind.Bundler, jsx: JsxEmit.ReactJSX, types: [] });
  return getPreEmitDiagnostics(program).map(({ file, start, messageText }) => `${file ? `${file.fileName.slice(root.length + 1)}:${file.getLineAndCharacterOfPosition(start!).line + 1} ` : ''}${flattenDiagnosticMessageText(messageText, '\n').split('\n').at(-1)!.trim()}`);
}

let outDir: string | undefined;

afterEach(() => {
  if (outDir) {
    rmSync(outDir, { recursive: true, force: true });
    outDir = undefined;
  }
});

describe('collectLibraryElements', () => {
  it('gives the components by selector, two classes named alike imported under different names', () => {
    expect(ELEMENTS).toEqual([
      { selector: 'ui-card', local: 'Card2', className: 'Card', exportName: 'Card', module: 'card/card', type: 'Card2' },
      { selector: 'ui-tile', local: 'Card', className: 'Card', exportName: 'Card', module: 'tile/tile', type: 'Card' }
    ]);
  });

  it('types a generic class with any for each of its type parameters up to the first one with a default, which an element created from its tag has none of', () => {
    expect(GENERIC_ELEMENTS.map(({ selector, type }) => [selector, type])).toEqual([
      ['ui-grid', 'Grid'],
      ['ui-list', 'List<any>'],
      ['ui-table', 'Table<any, any>']
    ]);
  });

  it('leaves out the directives and the customized built-in elements, giving nothing without elements', () => {
    expect(collectLibraryElements(analysisOf([
      ['tooltip#Tooltip', metadata('directive', 'tooltip')],
      ['copy#CopyButton', metadata('component', 'copy-button', 'button')]
    ]))).toBeUndefined();
  });
});

describe('createElementsDeclarations', () => {
  it('types the tags of the elements in HTMLElementTagNameMap', () => {
    expect(createElementsDeclarations(ELEMENTS)).toBe([
      'import type { Card as Card2 } from \'./card/card.js\';',
      'import type { Card } from \'./tile/tile.js\';',
      '',
      'declare global {',
      '  interface HTMLElementTagNameMap {',
      '    \'ui-card\': Card2;',
      '    \'ui-tile\': Card;',
      '  }',
      '}',
      ''
    ].join('\n'));
  });

  it('types a generic class with its type arguments, importing it by its name', () => {
    const declarations = createElementsDeclarations(GENERIC_ELEMENTS);

    expect(declarations).toContain('import type { Table } from \'./table/table.js\';');
    expect(declarations).toContain('    \'ui-grid\': Grid;\n    \'ui-list\': List<any>;\n    \'ui-table\': Table<any, any>;');
  });
});

describe('createJsxDeclarations', () => {
  it('types the elements in the intrinsic elements of React, with their inputs, an on prop per event and the attributes of a field, except the ones its class has a member named like', () => {
    const declarations = createJsxDeclarations(ELEMENTS, FORM_FIELDS, declarationsOf(ELEMENTS));

    expect(declarations).toContain('import type { DetailedHTMLProps, HTMLAttributes } from \'react\';');
    expect(declarations).toContain('as `on${Name}`]?: (event: ElementEventMap<Element>[Name]) => void }');
    expect(declarations).toContain('declare module \'react\' {\n  namespace JSX {\n    interface IntrinsicElements {\n      \'ui-card\': XaendarJsxProps<Card2, \'disabled\'>;\n      \'ui-tile\': XaendarJsxProps<Card>;');
    expect(createJsxDeclarations(GENERIC_ELEMENTS, new Map(), declarationsOf(GENERIC_ELEMENTS))).toContain('      \'ui-table\': XaendarJsxProps<Table<any, any>>;');
  });
});

describe('the types of the tags', () => {
  it('type in JSX an output named like a native event, in place of the listener of React, the attributes of a field, what a host directive exposes, by its exposed name, and a required input, by the name of its property', () => {
    expect(check('app.tsx', `import type {} from './jsx';
export const typed = <ui-field id="a" value="b" name="c" disabled={false} onchange={event => event.detail.length} oninput={event => event.detail.length} onkeyDown={event => event.detail.toFixed()} onclosed={event => event.detail === true} />;
export const wrong = <ui-field onchange={event => event.detail.toFixed()} />;
export const native = <ui-field onChange={() => {}} />;
export const capture = <ui-field onChangeCapture={() => {}} />;
export const cased = <ui-field onKeyDown={() => {}} />;
export const held = <ui-field form="signup" />;
export const exposed = <ui-field hint={3} hint-size={1} onshown={event => event.detail.length} onopened={event => event.detail} onhint-moved={event => event.detail.toFixed()} />;
export const hint = <ui-field hint={true} />;
export const shown = <ui-field onshown={event => event.detail.toFixed()} />;
export const inner = <ui-field text="a" />;
export const required = [<ui-note heading="a" />, <ui-note heading={undefined} tone="b" />];
export const missing = <ui-note tone="b" />;
`)).toEqual([
      'app.tsx:3 Property \'toFixed\' does not exist on type \'string\'. Did you mean \'fixed\'?',
      expect.stringMatching(/^app\.tsx:4 Property 'onChange' does not exist on type .* Did you mean 'onchange'\?$/),
      expect.stringMatching(/^app\.tsx:5 Property 'onChangeCapture' does not exist/),
      expect.stringMatching(/^app\.tsx:6 Property 'onKeyDown' does not exist .* Did you mean 'onkeyDown'\?$/),
      expect.stringMatching(/^app\.tsx:7 Property 'form' does not exist/),
      'app.tsx:9 Type \'true\' is not assignable to type \'string | number | undefined\'.',
      'app.tsx:10 Property \'toFixed\' does not exist on type \'string\'. Did you mean \'fixed\'?',
      expect.stringMatching(/^app\.tsx:11 Property 'text' does not exist/),
      expect.stringMatching(/^app\.tsx:13 Property 'heading' is missing in type/)
    ]);
  });

  it('type in Vue an output named like a native event, the attributes of a field, never disabled by false, what a host directive exposes, by its exposed name, and a required input, by the name of its property', () => {
    expect(check('app.ts', `import type { GlobalComponents } from 'vue';
import type {} from './vue';
type Props = InstanceType<GlobalComponents['ui-field']>['$props'];
export const typed: Props = { id: 'a', value: 'b', name: 'c', form: 'd', disabled: true, onChange: event => event.detail.length, onInput: event => event.detail.length, onKeyDown: event => event.detail.toFixed() };
export const wrong: Props = { onInput: event => event.detail.toFixed() };
export const native: Props = { onKeydown: (event: Event) => event.type };
export const disabled: Props = { disabled: false };
export const exposed: Props = { hint: 3, hintSize: 1, 'aria-place': 'top', onShown: event => event.detail.length, onHintMoved: event => event.detail.toFixed() };
export const hint: Props = { hint: true };
export const shown: Props = { onShown: event => event.detail.toFixed() };
export const required: InstanceType<GlobalComponents['ui-note']>['$props'] = { heading: undefined };
export const missing: InstanceType<GlobalComponents['ui-note']>['$props'] = { tone: 'b' };
`)).toEqual([
      'app.ts:5 Property \'toFixed\' does not exist on type \'string\'. Did you mean \'fixed\'?',
      expect.stringMatching(/^app\.ts:7 Type 'false' is not assignable to type 'true/),
      'app.ts:9 Type \'true\' is not assignable to type \'string | number | undefined\'.',
      'app.ts:10 Property \'toFixed\' does not exist on type \'string\'. Did you mean \'fixed\'?',
      expect.stringMatching(/^app\.ts:12 Property 'heading' is missing in type/)
    ]);
  });
});

describe('createVueDeclarations', () => {
  it('types the elements in the global components of Vue, with their events and the attributes of a field, form even with a member named like it', () => {
    const declarations = createVueDeclarations(ELEMENTS, FORM_FIELDS, declarationsOf(ELEMENTS));

    expect(declarations).toContain('import type { HTMLAttributes, PublicProps } from \'vue\';');
    expect(declarations).toContain('as `on${Capitalize<Name>}`]?: (event: ElementEventMap<Element>[Name]) => void }');
    expect(declarations).toContain('declare module \'vue\' {\n  interface GlobalComponents {\n    \'ui-card\': XaendarVueElement<Card2, \'disabled\' | \'form\'>;\n    \'ui-tile\': XaendarVueElement<Card>;');
    expect(createVueDeclarations(GENERIC_ELEMENTS, new Map(), declarationsOf(GENERIC_ELEMENTS))).toContain('    \'ui-table\': XaendarVueElement<Table<any, any>>;');
  });
});

describe('the declarations of a component its module exports by another name', () => {
  it('import the class by that name, called as the class', () => {
    const elements = collectLibraryElements(analysisOf([
      ['badge/badge#Badge', Object.assign(metadata('component', 'ui-badge'), { exportName: 'default' })],
      ['card/card#Card', Object.assign(metadata('component', 'ui-card'), { exportName: 'UiCard' })]
    ]))!;

    expect(elements).toMatchObject([{ local: 'Badge', className: 'Badge', exportName: 'default' }, { local: 'Card', className: 'Card', exportName: 'UiCard' }]);
    for (const declarations of [createElementsDeclarations(elements), createJsxDeclarations(elements, new Map(), declarationsOf(elements)), createVueDeclarations(elements, new Map(), declarationsOf(elements))]) {
      expect(declarations).toContain('import type { default as Badge } from \'./badge/badge.js\';\nimport type { UiCard as Card } from \'./card/card.js\';\n');
    }
  });
});

describe('createElementsModule', () => {
  it('imports once each module declaring a component, the customized built-in ones too, and none of the directives', () => {
    const analysis = analysisOf([
      ['tile/tile#Tile', metadata('component', 'ui-tile')],
      ['card/card#Card', metadata('component', 'ui-card')],
      ['card/card#CardHeader', metadata('component', 'ui-card-header')],
      ['button/button#Button', metadata('component', 'ui-button', 'button')],
      ['tip/tip#Tip', metadata('directive', 'uiTip')]
    ]);

    expect(createElementsModule(analysis)).toBe('import \'./button/button.js\';\nimport \'./card/card.js\';\nimport \'./tile/tile.js\';\n');
  });
});

describe('writeElementsModule', () => {
  it('writes the module beside the ones of the browser, and of the server when the library renders there', async () => {
    outDir = toPosixPath(mkdtempSync(`${tmpdir()}/xaendar-element-types-`));
    mkdirSync(`${outDir}/server`);
    const analysis = analysisOf([['card/card#Card', metadata('component', 'ui-card')]]);

    await writeElementsModule(outDir, analysis, false);
    expect(readFileSync(`${outDir}/xaendar-elements.js`, 'utf-8')).toBe('import \'./card/card.js\';\n');
    expect(existsSync(`${outDir}/server/xaendar-elements.js`)).toBe(false);

    await writeElementsModule(outDir, analysis, true);
    expect(readFileSync(`${outDir}/server/xaendar-elements.js`, 'utf-8')).toBe('import \'./card/card.js\';\n');
    // Written with the types of the elements
    expect(existsSync(`${outDir}/xaendar-elements.d.ts`)).toBe(false);
  });

  it('declares the module of a library defining customized built-in elements only, which no other declaration types', async () => {
    outDir = toPosixPath(mkdtempSync(`${tmpdir()}/xaendar-element-types-`));

    await writeElementsModule(outDir, analysisOf([['button/button#Button', metadata('component', 'ui-button', 'button')]]), false);

    expect(readFileSync(`${outDir}/xaendar-elements.js`, 'utf-8')).toBe('import \'./button/button.js\';\n');
    expect(readFileSync(`${outDir}/xaendar-elements.d.ts`, 'utf-8')).toBe('export {};\n');
  });
});

describe('writeLibraryElementTypes', () => {
  it('writes the three files and references the one of the DOM from the declarations of the entry', async () => {
    outDir = toPosixPath(mkdtempSync(`${tmpdir()}/xaendar-element-types-`));
    writeFileSync(`${outDir}/public-api.d.ts`, 'export * from \'./card/card.js\';\n');

    await writeLibraryElementTypes(outDir, analysisOf([]), ELEMENTS, FORM_FIELDS, declarationsOf(ELEMENTS));

    expect(readFileSync(`${outDir}/public-api.d.ts`, 'utf-8')).toBe('/// <reference path="./xaendar-elements.d.ts" />\nexport * from \'./card/card.js\';\n');
    expect(readFileSync(`${outDir}/xaendar-elements.d.ts`, 'utf-8')).toBe(createElementsDeclarations(ELEMENTS));
    expect(readFileSync(`${outDir}/xaendar-jsx.d.ts`, 'utf-8')).toBe(createJsxDeclarations(ELEMENTS, FORM_FIELDS, declarationsOf(ELEMENTS)));
    expect(readFileSync(`${outDir}/xaendar-vue.d.ts`, 'utf-8')).toBe(createVueDeclarations(ELEMENTS, FORM_FIELDS, declarationsOf(ELEMENTS)));
  });

  it('references the file of the DOM by a relative path from an entry in a folder', async () => {
    outDir = toPosixPath(mkdtempSync(`${tmpdir()}/xaendar-element-types-`));
    mkdirSync(`${outDir}/lib`);
    writeFileSync(`${outDir}/lib/index.d.ts`, '');

    await writeLibraryElementTypes(outDir, analysisOf([], 'lib/index'), ELEMENTS, FORM_FIELDS, declarationsOf(ELEMENTS));

    expect(readFileSync(`${outDir}/lib/index.d.ts`, 'utf-8')).toBe('/// <reference path="../xaendar-elements.d.ts" />\n');
  });
});
