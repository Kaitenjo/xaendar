import { getOrInsertComputed } from '@xaendar/common';
import { createSourceFile, getDefaultLibFilePath, type InterfaceDeclaration, isIdentifier, isInterfaceDeclaration, isPropertySignature, isStringLiteral, isTypeReferenceNode, ScriptTarget, sys } from 'typescript';
import { HTML_ELEMENTS } from '../../costants/html-elements.constant';
import type { DomInterface, DomLibrary } from '../../types/dom-library.type';

/**
 * The name of the global class every component extends, through `CustomElement`.
 */
export const HTML_ELEMENT = 'HTMLElement';

/**
 * The interface of the DOM library mapping the tag of each native HTML element to its class.
 */
const TAG_NAME_MAP = 'HTMLElementTagNameMap';

/**
 * The interfaces of the DOM library whose members are the tags of the native elements.
 */
const TAG_NAME_MAPS: readonly string[] = [TAG_NAME_MAP, 'HTMLElementDeprecatedTagNameMap', 'SVGElementTagNameMap', 'MathMLElementTagNameMap'];

/**
 * The elements of MathML browsers have and the DOM library does not declare, since MathML Core leaves them out.
 */
const MATHML_EXTRA_ELEMENTS: ReadonlySet<string> = new Set(['menclose', 'mfenced']);

/**
 * The DOM library of the TypeScript of the project, read once (see {@link getDomLibrary}).
 */
let domLibrary: DomLibrary | undefined;

/**
 * The names of the members of each native class asked for so far, by name of the class (see
 * {@link getNativeClassMembers}).
 */
const nativeClassMembers = new Map<string, ReadonlySet<string>>();

/**
 * Gets the names of the members of `HTMLElement`, its own and the ones of the interfaces it extends (`Element`, `Node`,
 * `EventTarget`, `GlobalEventHandlers`…), as the `lib.dom.d.ts` of the TypeScript of the project declares them: the DOM
 * library declares `HTMLElement` as an interface and a variable, not as a class, so that the base classes of a component
 * cannot be followed up to it.
 *
 * N.B. Read once per process, and only when asked: parsing the DOM library takes a while. Do not read it for each
 * component.
 *
 * @returns The names, empty when the DOM library cannot be read.
 */
export function getHTMLElementMembers(): ReadonlySet<string> {
  return getNativeClassMembers(HTML_ELEMENT);
}

/**
 * Gets the names of the members of the class of a native element (`HTMLButtonElement`), its own and the ones of the
 * interfaces it extends, `HTMLElement` included, as the DOM library declares them (see {@link getHTMLElementMembers}):
 * the class a customized built-in element extends through `customElementOf`.
 *
 * @param name - The name of the class.
 * @returns The names, empty when the DOM library cannot be read or does not declare the class.
 */
export function getNativeClassMembers(name: string): ReadonlySet<string> {
  let members = nativeClassMembers.get(name);
  if (!members) {
    const names = new Set<string>();
    collectInterfaceMembers(getDomLibrary().interfaces, name, new Set(), names);
    members = names;
    nativeClassMembers.set(name, members);
  }

  return members;
}

/**
 * Gets the name of the class of a native HTML element, by its tag (`button` → `HTMLButtonElement`), as
 * `HTMLElementTagNameMap` of the DOM library declares it: the class a customized built-in element extending the tag
 * extends through `customElementOf`.
 *
 * @param tagName - The tag of the native element.
 * @returns The name of the class, `undefined` for a tag the library does not declare, or when it cannot be read.
 */
export function getNativeClassOfTag(tagName: string): string | undefined {
  return getDomLibrary().tagClasses.get(tagName);
}

/**
 * Tells whether a tag is the one of a native element of HTML, SVG or MathML, an obsolete one and one a single browser has
 * included, as the DOM library, the specification of HTML and the browsers name them.
 *
 * @param tagName - The tag, in the case of its element.
 * @returns `true` for a native element, and for any tag when the DOM library cannot be read.
 */
export function isNativeTag(tagName: string): boolean {
  const { interfaces } = getDomLibrary();
  return !interfaces.size || HTML_ELEMENTS.has(tagName) || MATHML_EXTRA_ELEMENTS.has(tagName) || TAG_NAME_MAPS.some(name => interfaces.get(name)?.members.includes(tagName));
}

/**
 * Reads the names of the members of an interface of a declaration file and of the interfaces it extends, following the
 * declarations of each interface the file merges.
 *
 * @param fileName - The path of the declaration file.
 * @param name - The name of the interface.
 * @returns The names, empty when the file cannot be read.
 */
export function readInterfaceMembers(fileName: string, name: string): ReadonlySet<string> {
  const names = new Set<string>();
  collectInterfaceMembers(readDomLibrary(fileName).interfaces, name, new Set(), names);
  return names;
}

/**
 * Reads the DOM library of the TypeScript of the project, once per process.
 *
 * N.B. Read once per process, and only when asked: parsing the DOM library takes a while. Do not read it for each
 * component or each class.
 *
 * @returns The library, empty when it cannot be read.
 */
function getDomLibrary(): DomLibrary {
  domLibrary ??= readDomLibrary(`${getDefaultLibFilePath({}).replace(/[^\\/]*$/, '')}lib.dom.d.ts`);
  return domLibrary;
}

/**
 * Reads the names the interfaces of a declaration file declare, and the classes of the native elements its
 * `HTMLElementTagNameMap` declares.
 *
 * N.B. The names alone, copied: the library is kept for the life of the process, and a node of its syntax tree, or a
 * string cut out of its text, would keep the whole of it in memory with them.
 *
 * @param fileName - The path of the declaration file.
 * @returns The library, empty when the file cannot be read.
 */
export function readDomLibrary(fileName: string): DomLibrary {
  const interfaces = new Map<string, DomInterface>();
  const tagClasses = new Map<string, string>();
  const text = sys.readFile(fileName);
  if (!text) {
    return { interfaces, tagClasses };
  }

  const { statements } = createSourceFile(fileName, text, ScriptTarget.Latest, false);
  for (let i = 0; i < statements.length; i++) {
    const statement = statements[i];
    if (isInterfaceDeclaration(statement)) {
      const name = statement.name.text;
      const { members, bases } = getOrInsertComputed(interfaces, name, () => ({ members: [], bases: [] }));
      collectMemberNames(statement, members);
      collectBaseNames(statement, bases);
      if (name === TAG_NAME_MAP) {
        collectTagClasses(statement, tagClasses);
      }
    }
  }

  return structuredClone({ interfaces, tagClasses });
}

/**
 * Collects the class of each tag a declaration of `HTMLElementTagNameMap` declares (`"button": HTMLButtonElement;`).
 *
 * @param declaration - The declaration of the interface.
 * @param tagClasses - The classes collected so far, by tag, filled in place.
 */
function collectTagClasses({ members }: InterfaceDeclaration, tagClasses: Map<string, string>): void {
  for (let i = 0; i < members.length; i++) {
    const member = members[i];
    if (isPropertySignature(member) && isStringLiteral(member.name) && member.type && isTypeReferenceNode(member.type) && isIdentifier(member.type.typeName)) {
      tagClasses.set(member.name.text, member.type.typeName.text);
    }
  }
}

/**
 * Collects the names of the members a declaration of an interface declares.
 *
 * @param declaration - The declaration of the interface.
 * @param names - The names collected so far, filled in place.
 */
function collectMemberNames({ members }: InterfaceDeclaration, names: string[]): void {
  for (let i = 0; i < members.length; i++) {
    const { name } = members[i];
    if (name && (isIdentifier(name) || isStringLiteral(name))) {
      names.push(name.text);
    }
  }
}

/**
 * Collects the names of the interfaces a declaration of an interface extends.
 *
 * @param declaration - The declaration of the interface.
 * @param names - The names collected so far, filled in place.
 */
function collectBaseNames({ heritageClauses }: InterfaceDeclaration, names: string[]): void {
  // An interface has one clause at most, `extends`
  const types = heritageClauses?.[0].types;
  if (types) {
    for (let i = 0; i < types.length; i++) {
      const { expression } = types[i];
      if (isIdentifier(expression)) {
        names.push(expression.text);
      }
    }
  }
}

/**
 * Collects the names of the members of an interface, then of the interfaces it extends.
 *
 * @param interfaces - The interfaces of the file, by name.
 * @param name - The name of the interface.
 * @param visited - The interfaces already collected, filled in place.
 * @param names - The names collected so far, filled in place.
 */
function collectInterfaceMembers(interfaces: ReadonlyMap<string, DomInterface>, name: string, visited: Set<string>, names: Set<string>): void {
  const declared = interfaces.get(name);
  if (!declared || visited.has(name)) {
    return;
  }

  visited.add(name);
  const { members, bases } = declared;
  for (let i = 0; i < members.length; i++) {
    names.add(members[i]);
  }

  for (let i = 0; i < bases.length; i++) {
    collectInterfaceMembers(interfaces, bases[i], visited, names);
  }
}
