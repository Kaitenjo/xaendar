import { readFile, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';
import type { FormAttribute } from '../../types/form-attribute.type';
import type { FormField } from '../../types/form-field.type';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryElement } from '../../types/library-element.type';

/**
 * The name of the module defining the elements of a library, which its package exports as `./elements`, without
 * extension: an application writing their tags outside Xaendar imports it for that alone. The entry cannot do it: the
 * bundlers drop an import of it that reads no name, as `sideEffects` leaves it out, so that importing one component from
 * it does not bring the others.
 */
export const ELEMENTS_MODULE = 'xaendar-elements';

/**
 * The declarations typing the elements of a library in the DOM (`HTMLElementTagNameMap`), always read with the entry,
 * and with the module defining them.
 */
export const ELEMENTS_DECLARATIONS = `${ELEMENTS_MODULE}.d.ts`;

/**
 * The declarations typing the elements of a library in JSX (React 19), read when the application imports them.
 */
export const JSX_DECLARATIONS = 'xaendar-jsx.d.ts';

/**
 * The declarations typing the elements of a library in the templates of Vue, read when the application imports them.
 */
export const VUE_DECLARATIONS = 'xaendar-vue.d.ts';

/**
 * The types of the events of an element, which the declarations for JSX and Vue share. An output may have the name of a
 * native event (`close`, `change`), so the type of the event tells it, not its name; the `detail` is taken out of the
 * event, since TypeScript joins the types of both, and an `InputEvent` has a `detail` of its own.
 */
const EVENT_TYPES: readonly string[] = [
  '/**',
  ' * The names of the outputs of an element and of the change events of its models.',
  ' */',
  'type XaendarEventName<Element> = { [Name in keyof ElementEventMap<Element> & string]: ElementEventMap<Element>[Name] extends CustomEvent ? Name : never }[keyof ElementEventMap<Element> & string];',
  '',
  '/**',
  ' * One of those events, as its listeners receive it.',
  ' */',
  'type XaendarEvent<Element, Name extends keyof ElementEventMap<Element>> = ElementEventMap<Element>[Name] extends CustomEvent<infer Detail> ? CustomEvent<Detail> : never;'
];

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
    elements.push({ selector: metadata.selector, local, className, exportName: metadata.exportName ?? className, module: key.slice(0, separator), type });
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
 * @param formFields - The ones the browser takes for fields of a form, by tag (see `collectFormFields`).
 * @returns A promise resolving once the files are written.
 */
export async function writeLibraryElementTypes(outDir: string, analysis: LibraryAnalysis, elements: LibraryElement[], formFields: ReadonlyMap<string, FormField>): Promise<void> {
  await writeFile(`${outDir}/${ELEMENTS_DECLARATIONS}`, createElementsDeclarations(elements), 'utf-8');
  await writeFile(`${outDir}/${JSX_DECLARATIONS}`, createJsxDeclarations(elements, formFields), 'utf-8');
  await writeFile(`${outDir}/${VUE_DECLARATIONS}`, createVueDeclarations(elements, formFields), 'utf-8');
  const entry = `${outDir}/${analysis.entry}.d.ts`;
  const path = posix.relative(posix.dirname(entry), `${outDir}/${ELEMENTS_DECLARATIONS}`);
  await writeFile(entry, `/// <reference path="${path.startsWith('.') ? path : `./${path}`}" />\n${await readFile(entry, 'utf-8')}`, 'utf-8');
}

/**
 * Writes the module defining the elements of a library (see {@link ELEMENTS_MODULE}), beside the ones of its build for
 * the browser and, when it renders on the server, of the one for the server.
 *
 * @param outDir - The folder of the package.
 * @param analysis - The analysis of the library.
 * @param ssr - Whether the library renders on the server.
 * @returns A promise resolving once the files are written.
 */
export async function writeElementsModule(outDir: string, analysis: LibraryAnalysis, ssr: boolean): Promise<void> {
  const code = createElementsModule(analysis);
  await writeFile(`${outDir}/${ELEMENTS_MODULE}.js`, code, 'utf-8');
  if (ssr) {
    await writeFile(`${outDir}/server/${ELEMENTS_MODULE}.js`, code, 'utf-8');
  }
}

/**
 * Writes the imports of the modules of the components a library exports, each one defining its elements when it is
 * evaluated: the customized built-in elements too, which an application writes as `<button is="ui-button">`.
 *
 * @param analysis - The analysis of the library.
 * @returns The content of the module, an import per line, in the order of the modules.
 */
export function createElementsModule(analysis: LibraryAnalysis): string {
  const modules = new Set<string>();
  for (const [key, { type }] of analysis.declarations) {
    if (type === 'component') {
      modules.add(key.slice(0, key.lastIndexOf('#')));
    }
  }

  return Array.from(modules).sort().map(module => `import './${module}.js';\n`).join('');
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
 * `onvalueChange`) listens to it. The listener React has for a native event with that name (`onChange`) is left out: it
 * never hears an output that does not bubble. A field of a form takes the attributes the browser reads on it, except the
 * ones its class has a member named like, which React would write over.
 *
 * @param elements - The elements of the library.
 * @param formFields - The ones the browser takes for fields of a form, by tag.
 * @returns The content of `xaendar-jsx.d.ts`.
 */
export function createJsxDeclarations(elements: LibraryElement[], formFields: ReadonlyMap<string, FormField>): string {
  return [
    'import type { DetailedHTMLProps, HTMLAttributes } from \'react\';',
    'import type { ElementEventMap, ElementProperties } from \'@xaendar/core\';',
    toImports(elements),
    '',
    ...EVENT_TYPES,
    '',
    '/**',
    ' * The attributes of a field of a form.',
    ' */',
    'type XaendarFieldAttributes = { disabled?: boolean; name?: string; form?: string };',
    '',
    '/**',
    ' * The listeners of React for the native events an element has an output named like (`onChange` for `change`), which',
    ' * `on` followed by the name of the output replaces.',
    ' */',
    'type XaendarReplacedListener<Element, Key = keyof HTMLAttributes<Element>> = Key extends string',
    '  ? Lowercase<Key> extends `on${Lowercase<XaendarEventName<Element>>}${\'\' | \'capture\'}` ? Key : never',
    '  : never;',
    '',
    '/**',
    ' * The props of an element in JSX: the attributes of React, its inputs, the attributes it takes as a field of a form, and',
    ' * a listener of each of its events.',
    ' */',
    'type XaendarJsxProps<Element, Attribute extends keyof XaendarFieldAttributes = never> = Omit<DetailedHTMLProps<HTMLAttributes<Element>, Element>, keyof ElementProperties<Element> | XaendarReplacedListener<Element>>',
    '  & ElementProperties<Element>',
    '  & Pick<XaendarFieldAttributes, Attribute>',
    '  & { [Name in XaendarEventName<Element> as `on${Name}`]?: (event: XaendarEvent<Element, Name>) => void };',
    '',
    'declare module \'react\' {',
    '  namespace JSX {',
    '    interface IntrinsicElements {',
    toEntries(elements, '      ', element => `XaendarJsxProps<${element.type}${toAttributes(formFields.get(element.selector), [])}>`),
    '    }',
    '  }',
    '}',
    ''
  ].join('\n');
}

/**
 * Writes the declarations typing the elements in the templates of Vue: their inputs as props, and their events, which
 * `@name` listens to. The compiler of Vue keeps the letters of the name on a tag it takes for a custom element, so
 * `@valueChange` listens to the event of a model. A field of a form takes the attributes the browser reads on it,
 * except the ones its class has a member named like, which Vue would write over (never `form`, always an attribute);
 * `disabled` is no boolean, since Vue writes `disabled="false"` for `false`, which disables the field.
 *
 * @param elements - The elements of the library.
 * @param formFields - The ones the browser takes for fields of a form, by tag.
 * @returns The content of `xaendar-vue.d.ts`.
 */
export function createVueDeclarations(elements: LibraryElement[], formFields: ReadonlyMap<string, FormField>): string {
  return [
    'import type { HTMLAttributes, PublicProps } from \'vue\';',
    'import type { ElementEventMap, ElementProperties } from \'@xaendar/core\';',
    toImports(elements),
    '',
    ...EVENT_TYPES,
    '',
    '/**',
    ' * The attributes of a field of a form: `disabled` is `true` or left out (`undefined`), since Vue writes `false` as text,',
    ' * which disables the field.',
    ' */',
    'type XaendarFieldAttributes = { disabled?: true | undefined; name?: string; form?: string };',
    '',
    '/**',
    ' * An element as Vue reads a component of its templates: the attributes of Vue, its inputs, the attributes it takes as a',
    ' * field of a form, and a listener of each of its events.',
    ' */',
    'type XaendarVueElement<Element, Attribute extends keyof XaendarFieldAttributes = never> = new () => Element & {',
    '  $props: Omit<HTMLAttributes, keyof ElementProperties<Element> | `on${Capitalize<XaendarEventName<Element>>}`>',
    '    & ElementProperties<Element>',
    '    & Pick<XaendarFieldAttributes, Attribute>',
    '    & PublicProps',
    '    & { [Name in XaendarEventName<Element> as `on${Capitalize<Name>}`]?: (event: XaendarEvent<Element, Name>) => void };',
    '};',
    '',
    'declare module \'vue\' {',
    '  interface GlobalComponents {',
    toEntries(elements, '    ', element => `XaendarVueElement<${element.type}${toAttributes(formFields.get(element.selector), ['form'])}>`),
    '  }',
    '}',
    ''
  ].join('\n');
}

/**
 * Writes the type argument naming the attributes an element takes as a field of a form.
 *
 * @param field - What is known of the field, `undefined` when the element is none.
 * @param written - The ones the framework writes as attributes even when the element has a member named like them.
 * @returns The argument after a comma, empty without attributes.
 */
function toAttributes(field: FormField | undefined, written: readonly FormAttribute[]): string {
  const attributes = field?.attributes.filter(attribute => written.includes(attribute) || !field.members.includes(attribute));
  return attributes?.length ? `, ${attributes.map(attribute => `'${attribute}'`).join(' | ')}` : '';
}

/**
 * Writes the imports of the classes of the elements, from the declarations of their modules.
 *
 * @param elements - The elements.
 * @returns The imports, one per line.
 */
function toImports(elements: LibraryElement[]): string {
  return elements.map(({ local, exportName, module }) => `import type { ${local === exportName ? local : `${exportName} as ${local}`} } from './${module}.js';`).join('\n');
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
