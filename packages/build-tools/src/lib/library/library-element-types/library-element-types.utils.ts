import { readFile, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryElement } from '../../types/library-element.type';

/**
 * The declarations typing the elements of a library in the DOM (`HTMLElementTagNameMap`), always read with the entry.
 */
export const ELEMENTS_DECLARATIONS = 'xaendar-elements.d.ts';

/**
 * The declarations typing the elements of a library in JSX (React 19), read when the application imports them.
 */
export const JSX_DECLARATIONS = 'xaendar-jsx.d.ts';

/**
 * The declarations typing the elements of a library in the templates of Vue, read when the application imports them.
 */
export const VUE_DECLARATIONS = 'xaendar-vue.d.ts';

/**
 * Gives the elements a library defines: its components, a customized built-in element excepted, since its tag is the
 * native one it extends. Two classes with the same name get different local names, and a generic class is typed with
 * `any` for each of its type parameters up to the first one with a default, which the others follow: an element created
 * from its tag has no type arguments.
 *
 * @param analysis - The analysis of the library.
 * @returns The elements, by selector, or `undefined` when the library defines none.
 */
export function collectLibraryElements(analysis: LibraryAnalysis): LibraryElement[] | undefined {
  const elements = new Array<LibraryElement>();
  const locals = new Set<string>();
  for (const [key, metadata] of analysis.declarations) {
    if (metadata.type !== 'component' || metadata.extends !== undefined) {
      continue;
    }

    const separator = key.lastIndexOf('#');
    const className = key.slice(separator + 1);
    let local = className;
    for (let index = 2; locals.has(local); index++) {
      local = `${className}${index}`;
    }

    locals.add(local);
    const parameters = metadata.typeParameters ?? [];
    const firstDefault = parameters.findIndex(({ hasDefault }) => hasDefault);
    const required = firstDefault === -1 ? parameters.length : firstDefault;
    const type = required ? `${local}<${new Array<string>(required).fill('any').join(', ')}>` : local;
    elements.push({ selector: metadata.selector, local, className, module: key.slice(0, separator), type });
  }

  return elements.length ? elements.sort((first, second) => first.selector.localeCompare(second.selector, 'en')) : undefined;
}

/**
 * Writes the declarations typing the elements of a library beside the others: `xaendar-elements.d.ts`, read with the
 * entry through a reference written at its top, and `xaendar-jsx.d.ts` and `xaendar-vue.d.ts`, which an application
 * imports to type them in JSX and in the templates of Vue (`import type {} from 'my-library/jsx'`).
 *
 * @param outDir - The folder of the package.
 * @param analysis - The analysis of the library.
 * @param elements - The elements of the library.
 * @returns A promise resolving once the files are written.
 */
export async function writeLibraryElementTypes(outDir: string, analysis: LibraryAnalysis, elements: LibraryElement[]): Promise<void> {
  await writeFile(`${outDir}/${ELEMENTS_DECLARATIONS}`, createElementsDeclarations(elements), 'utf-8');
  await writeFile(`${outDir}/${JSX_DECLARATIONS}`, createJsxDeclarations(elements), 'utf-8');
  await writeFile(`${outDir}/${VUE_DECLARATIONS}`, createVueDeclarations(elements), 'utf-8');
  const entry = `${outDir}/${analysis.entry}.d.ts`;
  const path = posix.relative(posix.dirname(entry), `${outDir}/${ELEMENTS_DECLARATIONS}`);
  await writeFile(entry, `/// <reference path="${path.startsWith('.') ? path : `./${path}`}" />\n${await readFile(entry, 'utf-8')}`, 'utf-8');
}

/**
 * Writes the declarations typing the elements in the DOM: `querySelector`, `createElement` and the others give their
 * class.
 *
 * @param elements - The elements of the library.
 * @returns The content of `xaendar-elements.d.ts`.
 */
export function createElementsDeclarations(elements: LibraryElement[]): string {
  return [
    toImports(elements),
    '',
    'declare global {',
    '  interface HTMLElementTagNameMap {',
    toEntries(elements, '    ', element => element.type),
    '  }',
    '}',
    ''
  ].join('\n');
}

/**
 * Writes the declarations typing the elements in JSX, as React 19 renders a custom element: a prop the element has is
 * assigned to its property, the inputs included, and `on` followed by the exact name of an event (`onclosed`,
 * `onvalueChange`) listens to it.
 *
 * @param elements - The elements of the library.
 * @returns The content of `xaendar-jsx.d.ts`.
 */
export function createJsxDeclarations(elements: LibraryElement[]): string {
  return [
    'import type { DetailedHTMLProps, HTMLAttributes } from \'react\';',
    'import type { ElementEventMap, ElementProperties } from \'@xaendar/core\';',
    toImports(elements),
    '',
    '/**',
    ' * The props of an element in JSX: the attributes of React, its inputs, and a listener of each of its events.',
    ' */',
    'type XaendarJsxProps<Element> = Omit<DetailedHTMLProps<HTMLAttributes<Element>, Element>, keyof ElementProperties<Element>>',
    '  & ElementProperties<Element>',
    '  & { [Name in Exclude<keyof ElementEventMap<Element>, keyof HTMLElementEventMap> & string as `on${Name}`]?: (event: ElementEventMap<Element>[Name]) => void };',
    '',
    'declare module \'react\' {',
    '  namespace JSX {',
    '    interface IntrinsicElements {',
    toEntries(elements, '      ', element => `XaendarJsxProps<${element.type}>`),
    '    }',
    '  }',
    '}',
    ''
  ].join('\n');
}

/**
 * Writes the declarations typing the elements in the templates of Vue: their inputs as props, and the events Vue can
 * listen to with `@name`, the ones whose name holds no upper case letter (Vue turns `@valueChange` into the event
 * `value-change`).
 *
 * @param elements - The elements of the library.
 * @returns The content of `xaendar-vue.d.ts`.
 */
export function createVueDeclarations(elements: LibraryElement[]): string {
  return [
    'import type { HTMLAttributes, PublicProps } from \'vue\';',
    'import type { ElementEventMap, ElementProperties } from \'@xaendar/core\';',
    toImports(elements),
    '',
    '/**',
    ' * An element as Vue reads a component of its templates: the attributes of Vue, its inputs, and a listener of each of',
    ' * its events Vue can listen to.',
    ' */',
    'type XaendarVueElement<Element> = new () => Element & {',
    '  $props: Omit<HTMLAttributes, keyof ElementProperties<Element>>',
    '    & ElementProperties<Element>',
    '    & PublicProps',
    '    & { [Name in Exclude<keyof ElementEventMap<Element>, keyof HTMLElementEventMap> & string as Name extends Lowercase<Name> ? `on${Capitalize<Name>}` : never]?: (event: ElementEventMap<Element>[Name]) => void };',
    '};',
    '',
    'declare module \'vue\' {',
    '  interface GlobalComponents {',
    toEntries(elements, '    ', element => `XaendarVueElement<${element.type}>`),
    '  }',
    '}',
    ''
  ].join('\n');
}

/**
 * Writes the imports of the classes of the elements, from the declarations of their modules.
 *
 * @param elements - The elements.
 * @returns The imports, one per line.
 */
function toImports(elements: LibraryElement[]): string {
  return elements.map(({ local, className, module }) => `import type { ${local === className ? className : `${className} as ${local}`} } from './${module}.js';`).join('\n');
}

/**
 * Writes the entries of an interface, one per element, keyed by its tag.
 *
 * @param elements - The elements.
 * @param indent - The indentation of the entries.
 * @param type - Gives the type of an element.
 * @returns The entries, one per line.
 */
function toEntries(elements: LibraryElement[], indent: string, type: (element: LibraryElement) => string): string {
  return elements.map(element => `${indent}'${element.selector}': ${type(element)};`).join('\n');
}
