import type { ComponentOrDirectiveMetadata } from '@xaendar/compiler';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import type { FormField } from '../../types/form-field.type';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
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
    const declarations = createJsxDeclarations(ELEMENTS, FORM_FIELDS);

    expect(declarations).toContain('import type { DetailedHTMLProps, HTMLAttributes } from \'react\';');
    expect(declarations).toContain('as `on${Name}`]?: (event: ElementEventMap<Element>[Name]) => void }');
    expect(declarations).toContain('declare module \'react\' {\n  namespace JSX {\n    interface IntrinsicElements {\n      \'ui-card\': XaendarJsxProps<Card2, \'disabled\'>;\n      \'ui-tile\': XaendarJsxProps<Card>;');
    expect(createJsxDeclarations(GENERIC_ELEMENTS, new Map())).toContain('      \'ui-table\': XaendarJsxProps<Table<any, any>>;');
  });
});

describe('createVueDeclarations', () => {
  it('types the elements in the global components of Vue, with their events and the attributes of a field, form even with a member named like it', () => {
    const declarations = createVueDeclarations(ELEMENTS, FORM_FIELDS);

    expect(declarations).toContain('import type { HTMLAttributes, PublicProps } from \'vue\';');
    expect(declarations).toContain('as `on${Capitalize<Name>}`]?: (event: ElementEventMap<Element>[Name]) => void }');
    expect(declarations).toContain('declare module \'vue\' {\n  interface GlobalComponents {\n    \'ui-card\': XaendarVueElement<Card2, \'disabled\' | \'form\'>;\n    \'ui-tile\': XaendarVueElement<Card>;');
    expect(createVueDeclarations(GENERIC_ELEMENTS, new Map())).toContain('    \'ui-table\': XaendarVueElement<Table<any, any>>;');
  });
});

describe('the declarations of a component its module exports by another name', () => {
  it('import the class by that name, called as the class', () => {
    const elements = collectLibraryElements(analysisOf([
      ['badge/badge#Badge', Object.assign(metadata('component', 'ui-badge'), { exportName: 'default' })],
      ['card/card#Card', Object.assign(metadata('component', 'ui-card'), { exportName: 'UiCard' })]
    ]))!;

    expect(elements).toMatchObject([{ local: 'Badge', className: 'Badge', exportName: 'default' }, { local: 'Card', className: 'Card', exportName: 'UiCard' }]);
    for (const declarations of [createElementsDeclarations(elements), createJsxDeclarations(elements, new Map()), createVueDeclarations(elements, new Map())]) {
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
  });
});

describe('writeLibraryElementTypes', () => {
  it('writes the three files and references the one of the DOM from the declarations of the entry', async () => {
    outDir = toPosixPath(mkdtempSync(`${tmpdir()}/xaendar-element-types-`));
    writeFileSync(`${outDir}/public-api.d.ts`, 'export * from \'./card/card.js\';\n');

    await writeLibraryElementTypes(outDir, analysisOf([]), ELEMENTS, FORM_FIELDS);

    expect(readFileSync(`${outDir}/public-api.d.ts`, 'utf-8')).toBe('/// <reference path="./xaendar-elements.d.ts" />\nexport * from \'./card/card.js\';\n');
    expect(readFileSync(`${outDir}/xaendar-elements.d.ts`, 'utf-8')).toBe(createElementsDeclarations(ELEMENTS));
    expect(readFileSync(`${outDir}/xaendar-jsx.d.ts`, 'utf-8')).toBe(createJsxDeclarations(ELEMENTS, FORM_FIELDS));
    expect(readFileSync(`${outDir}/xaendar-vue.d.ts`, 'utf-8')).toBe(createVueDeclarations(ELEMENTS, FORM_FIELDS));
  });

  it('references the file of the DOM by a relative path from an entry in a folder', async () => {
    outDir = toPosixPath(mkdtempSync(`${tmpdir()}/xaendar-element-types-`));
    mkdirSync(`${outDir}/lib`);
    writeFileSync(`${outDir}/lib/index.d.ts`, '');

    await writeLibraryElementTypes(outDir, analysisOf([], 'lib/index'), ELEMENTS, FORM_FIELDS);

    expect(readFileSync(`${outDir}/lib/index.d.ts`, 'utf-8')).toBe('/// <reference path="../xaendar-elements.d.ts" />\n');
  });
});
