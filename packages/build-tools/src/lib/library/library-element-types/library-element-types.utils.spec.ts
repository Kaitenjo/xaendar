import type { ComponentOrDirectiveMetadata } from '@xaendar/compiler';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import { toPosixPath } from '../../utils/path/path.utils';
import { collectLibraryElements, createElementsDeclarations, createJsxDeclarations, createVueDeclarations, writeLibraryElementTypes } from './library-element-types.utils';

/**
 * A component or a directive of a library, with the selector given.
 */
const metadata = (type: 'component' | 'directive', selector: string, extended?: string) => ({ type, selector, extends: extended }) as unknown as ComponentOrDirectiveMetadata;

/**
 * What the build reads of a library declaring the components and directives given, its entry the one given.
 */
const analysisOf = (declarations: Array<[string, ComponentOrDirectiveMetadata]>, entry = 'public-api'): LibraryAnalysis => ({
  base: '/lib/src',
  entry,
  entries: {},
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
      { selector: 'ui-card', local: 'Card2', className: 'Card', module: 'card/card' },
      { selector: 'ui-tile', local: 'Card', className: 'Card', module: 'tile/tile' }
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
});

describe('createJsxDeclarations', () => {
  it('types the elements in the intrinsic elements of React, with their inputs and an on prop per event', () => {
    const declarations = createJsxDeclarations(ELEMENTS);

    expect(declarations).toContain('import type { DetailedHTMLProps, HTMLAttributes } from \'react\';');
    expect(declarations).toContain('as `on${Name}`]?: (event: ElementEventMap<Element>[Name]) => void }');
    expect(declarations).toContain('declare module \'react\' {\n  namespace JSX {\n    interface IntrinsicElements {\n      \'ui-card\': XaendarJsxProps<Card2>;');
  });
});

describe('createVueDeclarations', () => {
  it('types the elements in the global components of Vue, with the events Vue can listen to', () => {
    const declarations = createVueDeclarations(ELEMENTS);

    expect(declarations).toContain('import type { HTMLAttributes, PublicProps } from \'vue\';');
    expect(declarations).toContain('Name extends Lowercase<Name> ? `on${Capitalize<Name>}` : never');
    expect(declarations).toContain('declare module \'vue\' {\n  interface GlobalComponents {\n    \'ui-card\': XaendarVueElement<Card2>;');
  });
});

describe('writeLibraryElementTypes', () => {
  it('writes the three files and references the one of the DOM from the declarations of the entry', async () => {
    outDir = toPosixPath(mkdtempSync(`${tmpdir()}/xaendar-element-types-`));
    writeFileSync(`${outDir}/public-api.d.ts`, 'export * from \'./card/card.js\';\n');

    await writeLibraryElementTypes(outDir, analysisOf([]), ELEMENTS);

    expect(readFileSync(`${outDir}/public-api.d.ts`, 'utf-8')).toBe('/// <reference path="./xaendar-elements.d.ts" />\nexport * from \'./card/card.js\';\n');
    expect(readFileSync(`${outDir}/xaendar-elements.d.ts`, 'utf-8')).toBe(createElementsDeclarations(ELEMENTS));
    expect(readFileSync(`${outDir}/xaendar-jsx.d.ts`, 'utf-8')).toBe(createJsxDeclarations(ELEMENTS));
    expect(readFileSync(`${outDir}/xaendar-vue.d.ts`, 'utf-8')).toBe(createVueDeclarations(ELEMENTS));
  });

  it('references the file of the DOM by a relative path from an entry in a folder', async () => {
    outDir = toPosixPath(mkdtempSync(`${tmpdir()}/xaendar-element-types-`));
    mkdirSync(`${outDir}/lib`);
    writeFileSync(`${outDir}/lib/index.d.ts`, '');

    await writeLibraryElementTypes(outDir, analysisOf([], 'lib/index'), ELEMENTS);

    expect(readFileSync(`${outDir}/lib/index.d.ts`, 'utf-8')).toBe('/// <reference path="../xaendar-elements.d.ts" />\n');
  });
});
