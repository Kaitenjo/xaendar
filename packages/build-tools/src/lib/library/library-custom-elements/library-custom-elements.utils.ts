import { getOrInsertComputed } from '@xaendar/common';
import { type ComponentMetadata, type ComponentEventMetadata, type ExtensionRegistry, listTypeReferences, parseTemplate, walkTemplate } from '@xaendar/compiler';
import { getComponentParts } from '@xaendar/language-core';
import { toModelName } from '@xaendar/internals';
import { dirname } from 'node:path';
import { type ClassDeclaration, displayPartsToString, type Expression, findAncestor, forEachChild, getCombinedModifierFlags, getDecorators, isArrayLiteralExpression, isCallExpression, isClassDeclaration, isIdentifier, isImportDeclaration, isMethodDeclaration, isNoSubstitutionTemplateLiteral, isNumericLiteral, isObjectLiteralExpression, isPrefixUnaryExpression, isPropertyDeclaration, isStringLiteral, type InterfaceType, type JSDocTagInfo, ModifierFlags, type Node, type Program, SignatureKind, type StringLiteral, type Symbol as TypeScriptSymbol, SymbolFlags, SyntaxKind, sys, type Type, type TypeChecker, TypeFlags, TypeFormatFlags, type TypeReference } from 'typescript';
import type { CustomElementsManifestAttribute } from '../../types/custom-elements-manifest/custom-elements-manifest-attribute.type';
import type { CustomElementsManifestCssProperty } from '../../types/custom-elements-manifest/custom-elements-manifest-css-property.type';
import type { CustomElementsManifestDeclaration } from '../../types/custom-elements-manifest/custom-elements-manifest-declaration.type';
import type { CustomElementsManifestDocumented } from '../../types/custom-elements-manifest/custom-elements-manifest-documented.type';
import type { CustomElementsManifestExport } from '../../types/custom-elements-manifest/custom-elements-manifest-export.type';
import type { CustomElementsManifestField } from '../../types/custom-elements-manifest/custom-elements-manifest-field.type';
import type { CustomElementsManifestMethod } from '../../types/custom-elements-manifest/custom-elements-manifest-method.type';
import type { CustomElementsManifestModule } from '../../types/custom-elements-manifest/custom-elements-manifest-module.type';
import type { CustomElementsManifestReference } from '../../types/custom-elements-manifest/custom-elements-manifest-reference.type';
import type { CustomElementsManifestTyped } from '../../types/custom-elements-manifest/custom-elements-manifest-typed.type';
import type { CustomElementsManifest } from '../../types/custom-elements-manifest/custom-elements-manifest.type';
import type { ElementSource } from '../../types/element-source.type';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import { resolvePosixPath, toPosixPath } from '../../utils/path/path.utils';

/**
 * The file of the package holding the Custom Elements Manifest of the library.
 */
export const CUSTOM_ELEMENTS_MANIFEST = 'custom-elements.json';

/**
 * The name of the accessor a type of the metadata reads, from the class declaring it.
 */
const ACCESSOR_NAME = /\['([^']+)'\]/;

/**
 * The content of a JSDoc tag naming something of an element (`{<color>} [--card-color=black] - The colour`): its syntax,
 * its name, with a default when it is between brackets, and its description. The default slot has no name.
 */
const DOCUMENTED_TAG = /^(?:\{([^}]*)\}\s*)?(?:\[([^\]=]+)(?:=([^\]]*))?\]|([^\s-]\S*|--\S+))?\s*(?:-\s+)?([\s\S]*)$/;

/**
 * Describes the elements of a library as a Custom Elements Manifest, for the tools that do not know Xaendar: the
 * inputs as properties, the attributes writing them, the public methods, the events with the type of their object, the
 * slots and the parts of the template, with the descriptions of the JSDoc, where a class declares its custom properties
 * of CSS (`@cssprop`) and describes its slots (`@slot`) and its parts (`@csspart`). The compiler and the editor of
 * Xaendar never read it: `xaendar-manifest.json` holds what the format cannot say (the aliases, the generic classes, the
 * directives, the templates a component reads from its content).
 *
 * A customized built-in element is left out, as in the declarations of the elements: the format has no way to tell its
 * `is` from a tag.
 *
 * @param analysis - What the build reads of the sources of the library (see `analyzeLibrary`).
 * @param program - The program of the library.
 * @param registry - The compiler extensions the templates may use.
 * @returns The manifest, `undefined` when the library defines no element.
 */
export function createCustomElementsManifest(analysis: LibraryAnalysis, program: Program, registry?: ExtensionRegistry): CustomElementsManifest | undefined {
  const modules = new Map<string, CustomElementsManifestModule>();
  const moduleOf = (name: string): CustomElementsManifestModule => {
    const path = `${name}.js`;
    return getOrInsertComputed(modules, path, () => ({ kind: 'javascript-module', path, declarations: [], exports: [] }));
  };

  for (const [key, metadata] of analysis.declarations) {
    if (metadata.type !== 'component' || metadata.extends !== undefined) {
      continue;
    }

    const module = moduleOf(key.slice(0, key.indexOf('#')));
    module.declarations.push(describeElement(metadata as ComponentMetadata, toElementSource(analysis.entries[module.path.slice(0, -3)], metadata.className, analysis.base, program), registry));
    module.exports.push({ kind: 'custom-element-definition', name: metadata.selector, declaration: { name: metadata.className, module: module.path } });
  }

  if (!modules.size) {
    return undefined;
  }

  const paths = Object.keys(analysis.exports);
  for (let i = 0; i < paths.length; i++) {
    const exported = Object.entries(analysis.exports[paths[i]]);
    const name = paths[i] === '.' ? analysis.entry : analysis.secondaryEntries[paths[i]]?.name ?? paths[i].slice(2);
    for (let j = 0; j < exported.length; j++) {
      addExport(exported[j][0], exported[j][1], name, moduleOf, modules);
    }
  }

  return { schemaVersion: '2.1.0', modules: Array.from(modules.values()) };
}

/**
 * Adds the class of an element to the exports of a module, once: a secondary entry may be the module declaring it.
 *
 * @param exportName - The name the module exports the class as.
 * @param key - The key of the declaration of the class.
 * @param name - The name of the module in the build.
 * @param moduleOf - Gives a module of the manifest, created when it has none.
 * @param modules - The modules of the manifest, by path.
 */
function addExport(exportName: string, key: string, name: string, moduleOf: (name: string) => CustomElementsManifestModule, modules: ReadonlyMap<string, CustomElementsManifestModule>): void {
  const separator = key.indexOf('#');
  const module = `${key.slice(0, separator)}.js`;
  const className = key.slice(separator + 1);
  // A directive, a customized built-in element: the manifest declares none
  if (!modules.get(module)?.declarations.some(declaration => declaration.name === className)) {
    return;
  }

  const { exports } = moduleOf(name);
  if (!exports.some(entry => entry.kind === 'js' && entry.name === exportName)) {
    const entry: CustomElementsManifestExport = { kind: 'js', name: exportName, declaration: { name: className, module } };
    exports.push(entry);
  }
}

/**
 * Finds the class of an element in the program declaring it, where its types and its JSDoc are read.
 *
 * @param fileName - The path of its module.
 * @param className - Its name.
 * @param base - The folder of the sources, the one of the entry for a library.
 * @param program - The program.
 * @returns The class, its type and what reads them.
 */
export function toElementSource(fileName: string, className: string, base: string, program: Program): ElementSource {
  const klass = program.getSourceFile(fileName)!.statements.find((statement): statement is ClassDeclaration => isClassDeclaration(statement) && statement.name?.text === className)!;
  const checker = program.getTypeChecker();
  const symbol = checker.getSymbolAtLocation(klass.name!)!;
  return { base, checker, program, klass, symbol, type: checker.getDeclaredTypeOfSymbol(symbol) };
}

/**
 * Describes an element.
 *
 * @param metadata - The metadata of its component.
 * @param source - Its class.
 * @param registry - The compiler extensions its template may use.
 * @returns The declaration.
 */
export function describeElement(metadata: ComponentMetadata, source: ElementSource, registry: ExtensionRegistry | undefined): CustomElementsManifestDeclaration {
  const { checker, symbol } = source;
  const tags = symbol.getJsDocTags(checker);
  const { fields, attributes } = describeInputs(metadata, source);
  const members = [...fields, ...describeMethods(source)];
  const events = describeEvents(metadata, source);
  const slots = mergeDocumented(readSlots(metadata, registry), readDocumentedTags(tags, 'slot'));
  const cssParts = mergeDocumented(getComponentParts(metadata, sys.readFile, registry)?.names ?? [], readDocumentedTags(tags, 'csspart', 'part'));
  const cssProperties = readDocumentedTags(tags, 'cssprop', 'cssproperty');
  const superclass = readSuperclass(source);
  return {
    kind: 'class',
    customElement: true,
    tagName: metadata.selector,
    name: metadata.className,
    ...readJsDoc(symbol, checker),
    ...(superclass && { superclass }),
    ...(members.length && { members }),
    ...(attributes.length && { attributes }),
    ...(events.length && { events }),
    ...(slots.length && { slots }),
    ...(cssParts.length && { cssParts }),
    ...(cssProperties.length && { cssProperties })
  };
}

/**
 * Describes the inputs of an element, by the name of the property code outside Xaendar assigns, with the attributes
 * writing them.
 *
 * @param metadata - The metadata of its component.
 * @param source - Its class.
 * @returns The properties and the attributes.
 */
function describeInputs({ properties }: ComponentMetadata, source: ElementSource): { fields: CustomElementsManifestField[], attributes: CustomElementsManifestAttribute[] } {
  const { checker } = source;
  const fields = new Array<CustomElementsManifestField>();
  const attributes = new Array<CustomElementsManifestAttribute>();
  for (const [key, input] of properties) {
    const { name: property, exposed, attribute } = input;
    const symbol = findAccessor(property, input, source);
    const type = symbol && findValueType(checker.getTypeOfSymbol(symbol), checker, 'InputSignal', 'ModelSignal');
    const value = symbol && readDefault(symbol, checker);
    const described = {
      ...(type && { type: { text: writeType(type, checker) } }),
      ...(value !== undefined && { default: value }),
      ...(symbol && readJsDoc(symbol, checker))
    };
    // The element holds an input of a host directive under the name it is exposed with
    const name = exposed ? key : property;
    fields.push({ kind: 'field', name, ...described, ...(attribute !== undefined && { attribute }) });
    if (attribute !== undefined) {
      attributes.push({ name: attribute, fieldName: name, ...described });
    }
  }

  return { fields, attributes };
}

/**
 * Describes the events of an element: a `CustomEvent` whose detail is the value of the output or of the model. The event
 * of a model gets no description: the JSDoc of the accessor tells its value.
 *
 * @param metadata - The metadata of its component.
 * @param source - Its class.
 * @returns The events.
 */
function describeEvents({ properties, events }: ComponentMetadata, source: ElementSource): CustomElementsManifestTyped[] {
  const { checker } = source;
  return Array.from(events, ([name, event]) => {
    const model = properties.get(toModelName(name)!);
    const symbol = findAccessor(name, event, source) ?? (model && findAccessor(model.name, model, source));
    const type = symbol && checker.getTypeOfSymbol(symbol);
    const detail = type && findValueType(type, checker, 'Output', 'ModelSignal');
    return { name, type: { text: `CustomEvent<${detail ? writeType(detail, checker) : 'unknown'}>` }, ...(type?.symbol?.name === 'Output' && readJsDoc(symbol!, checker)) };
  });
}

/**
 * Finds the accessor of an input or of an event: where the metadata tell it is declared, in the class of a host
 * directive too, or, for one of a compiled library, in the type of the class of the element, or in the class of the host
 * directive its type names.
 *
 * @param name - The name of the accessor.
 * @param binding - The metadata of the input or of the event.
 * @param source - The class of the element.
 * @returns The accessor, `undefined` when it declares no type of its value and a host directive of a compiled library holds it.
 */
export function findAccessor(name: string, { declaration, exposed, type: text }: Pick<ComponentEventMetadata, 'declaration' | 'type'> & { readonly exposed?: boolean }, { checker, program, type }: ElementSource): TypeScriptSymbol | undefined {
  if (!declaration) {
    return exposed ? findExposedAccessor(text, checker, program) : type.getProperty(name);
  }

  const find = (node: Node): Node | undefined => (isPropertyDeclaration(node) && node.name.getStart() === declaration.span.start ? node.name : forEachChild(node, find));
  const accessor = find(program.getSourceFile(declaration.fileName)!);
  return accessor && checker.getSymbolAtLocation(accessor);
}

/**
 * Finds the accessor a host directive of a compiled library declares, in the declarations of its package.
 *
 * @param text - The type of its value in the metadata, which reads it from the class
 *   (`ReturnType<import('/kit/tip').Tip['text']>`).
 * @param checker - The type checker of the program.
 * @param program - The program of the library.
 * @returns The accessor, `undefined` when the type names none.
 */
function findExposedAccessor(text: string, checker: TypeChecker, program: Program): TypeScriptSymbol | undefined {
  const reference = listTypeReferences(text)?.[0];
  const file = reference && program.getSourceFile(`${reference.module}.d.ts`);
  const directive = file && checker.getExportsOfModule(checker.getSymbolAtLocation(file)!).find(({ name }) => name === reference.name);
  return directive && checker.getDeclaredTypeOfSymbol(directive).getProperty(ACCESSOR_NAME.exec(text)![1]);
}

/**
 * Describes the public methods the library declares on the class of an element, inherited from its own base classes too:
 * never the hooks of the lifecycle and what `CustomElement` declares, a name starting with `_` or a method marked
 * `@internal`, as the ones only the template calls should be.
 *
 * @param source - The class.
 * @returns The methods.
 */
function describeMethods({ base, checker, type: classType, klass }: ElementSource): CustomElementsManifestMethod[] {
  const inherited = findForeignBase(classType, base, checker);
  const methods = new Array<CustomElementsManifestMethod>();
  const properties = classType.getProperties();
  for (let i = 0; i < properties.length; i++) {
    const symbol = properties[i];
    const declaration = symbol.valueDeclaration;
    if (!declaration || !isMethodDeclaration(declaration) || !isIdentifier(declaration.name) || !isOfLibrary(declaration, base) || symbol.name.startsWith('_') || inherited?.getProperty(symbol.name)) {
      continue;
    }

    const tags = symbol.getJsDocTags(checker);
    if (getCombinedModifierFlags(declaration) & (ModifierFlags.Private | ModifierFlags.Protected) || tags.some(tag => tag.name === 'internal')) {
      continue;
    }

    // Without the `undefined` of an optional method
    const signature = checker.getSignaturesOfType(checker.getNonNullableType(checker.getTypeOfSymbol(symbol)), SignatureKind.Call)[0];
    const parameters = signature.getParameters().map((parameter): CustomElementsManifestTyped => {
      const node = parameter.valueDeclaration;
      const optional = !!(node && 'questionToken' in node && node.questionToken) || !!(node && 'initializer' in node && node.initializer);
      return { name: parameter.name, type: { text: writeType(checker.getTypeOfSymbolAtLocation(parameter, klass), checker) }, ...(optional && { optional }), ...readJsDoc(parameter, checker) };
    });
    methods.push({ kind: 'method', name: symbol.name, ...readJsDoc(symbol, checker), ...(parameters.length && { parameters }), return: { type: { text: writeType(signature.getReturnType(), checker) } } });
  }

  return methods;
}

/**
 * Finds the first base class of a class another package declares: `CustomElement`, or the component of another library.
 *
 * @param type - The type of the class.
 * @param base - The folder of the entry of the library.
 * @param checker - The type checker of the library.
 * @returns The type of the base class, `undefined` when it has none.
 */
function findForeignBase(type: Type, base: string, checker: TypeChecker): Type | undefined {
  const [parent] = checker.getBaseTypes(type as InterfaceType) as Array<Type | undefined>;
  const declaration = parent?.symbol?.valueDeclaration;
  return declaration && isOfLibrary(declaration, base) ? findForeignBase(parent!, base, checker) : parent;
}

/**
 * Tells whether a node is in a source of the library.
 *
 * @param node - The node.
 * @param base - The folder of the entry of the library.
 * @returns `true` when it is.
 */
function isOfLibrary(node: Node, base: string): boolean {
  const path = toPosixPath(node.getSourceFile().fileName);
  // The folder of a project holds the packages it depends on
  return path.startsWith(`${base}/`) && !path.includes('/node_modules/', base.length);
}

/**
 * Reads the class an element extends: one of the library, by its module in the package, or one a package exports.
 *
 * @param source - The class of the element.
 * @returns The reference, `undefined` when it extends an expression (a mixin).
 */
function readSuperclass({ base, checker, klass }: ElementSource): CustomElementsManifestReference | undefined {
  const parent = klass.heritageClauses?.find(({ token }) => token === SyntaxKind.ExtendsKeyword)?.types[0].expression;
  const symbol = parent && isIdentifier(parent) ? checker.getSymbolAtLocation(parent) : undefined;
  if (!symbol) {
    return undefined;
  }

  const target = symbol.flags & SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  const declaration = target.valueDeclaration;
  if (declaration && isOfLibrary(declaration, base)) {
    return { name: target.name, module: `${toPosixPath(declaration.getSourceFile().fileName).slice(base.length + 1).replace(/\.[cm]?tsx?$/, '')}.js` };
  }

  // The file declaring it does not tell the package: the import does
  const statement = findAncestor(symbol.declarations?.[0], isImportDeclaration);
  return { name: target.name, ...(statement && { package: (statement.moduleSpecifier as StringLiteral).text }) };
}

/**
 * Reads the slots of the template of an element, by name, the default one named by an empty string. The ones whose name
 * an expression computes are left out.
 *
 * @param metadata - The metadata of its component.
 * @param registry - The compiler extensions its template may use.
 * @returns The names, in the order of the template.
 */
function readSlots({ templateUrl, modulePath }: ComponentMetadata, registry: ExtensionRegistry | undefined): string[] {
  const text = templateUrl && sys.readFile(resolvePosixPath(dirname(modulePath), templateUrl));
  if (!text) {
    return [];
  }

  const names = new Set<string>();
  try {
    walkTemplate(parseTemplate(text, registry), [], {
      element: ({ tagName, attributes }) => {
        if (tagName === 'slot') {
          const value = attributes.find(attribute => attribute.name === 'name')?.value;
          if (value === undefined || typeof value === 'string') {
            names.add(value ?? '');
          }
        }
      }
    }, false, registry);
  } catch {
    // The build of the library reports the template that cannot be parsed
  }

  return Array.from(names);
}

/**
 * Puts together what the template of an element holds and what the JSDoc of its class describes, a description of
 * something the template does not name statically included.
 *
 * @param names - The names the template holds.
 * @param documented - What the JSDoc describes.
 * @returns The entries, the ones of the template first.
 */
function mergeDocumented(names: readonly string[], documented: readonly CustomElementsManifestDocumented[]): CustomElementsManifestDocumented[] {
  const entries = names.map(name => documented.find(entry => entry.name === name) ?? { name });
  return entries.concat(documented.filter(({ name }) => !names.includes(name)));
}

/**
 * Reads the JSDoc tags of a class describing something of the element (see {@link DOCUMENTED_TAG}).
 *
 * @param tags - The tags of the class.
 * @param names - The names of the tag.
 * @returns The entries, in order.
 */
function readDocumentedTags(tags: readonly JSDocTagInfo[], ...names: string[]): CustomElementsManifestCssProperty[] {
  return tags.filter(tag => names.includes(tag.name)).map(tag => {
    const [, syntax, bracketed, value, plain, description] = DOCUMENTED_TAG.exec(displayPartsToString(tag.text).trim())!;
    return {
      name: (bracketed ?? plain ?? '').trim(),
      ...(syntax && { syntax }),
      ...(value && { default: value }),
      ...(description && { description: description.trim() })
    };
  });
}

/**
 * Reads the description of a symbol and whether it is deprecated from its JSDoc, inherited from the member it overrides
 * when it has none.
 *
 * @param symbol - The symbol.
 * @param checker - The type checker of the library.
 * @returns What the JSDoc tells.
 */
function readJsDoc(symbol: TypeScriptSymbol, checker: TypeChecker): Omit<CustomElementsManifestDocumented, 'name'> {
  const description = displayPartsToString(symbol.getDocumentationComment(checker)).replace(/^-\s+/, '').trim();
  const deprecated = symbol.getJsDocTags(checker).find(tag => tag.name === 'deprecated');
  return { ...(description && { description }), ...(deprecated && { deprecated: displayPartsToString(deprecated.text) || true }) };
}

/**
 * Reads the value of an input until it is assigned: the one its JSDoc tells (`@default`), or the literal its decorator
 * is given (`@Property(false)`).
 *
 * @param symbol - The accessor of the input.
 * @param checker - The type checker of the library.
 * @returns The value, as the source writes it, `undefined` when it is not known.
 */
function readDefault(symbol: TypeScriptSymbol, checker: TypeChecker): string | undefined {
  const tag = symbol.getJsDocTags(checker).find(({ name }) => name === 'default' || name === 'defaultValue');
  if (tag) {
    return displayPartsToString(tag.text);
  }

  const declaration = symbol.valueDeclaration;
  const decorators = declaration && isPropertyDeclaration(declaration) ? getDecorators(declaration) : undefined;
  if (!decorators) {
    return undefined;
  }

  for (let i = 0; i < decorators.length; i++) {
    const { expression } = decorators[i];
    if (isCallExpression(expression) && isIdentifier(expression.expression) && (expression.expression.text === 'Property' || expression.expression.text === 'Model')) {
      const [value] = expression.arguments;
      return value && isLiteralValue(value) ? value.getText() : undefined;
    }
  }

  return undefined;
}

/**
 * Tells whether an expression is a value a reader understands out of its file: a literal, or an empty array or object.
 *
 * @param expression - The expression.
 * @returns `true` when it is.
 */
function isLiteralValue(expression: Expression): boolean {
  if (isPrefixUnaryExpression(expression)) {
    return isNumericLiteral(expression.operand);
  }

  return isStringLiteral(expression) || isNoSubstitutionTemplateLiteral(expression) || isNumericLiteral(expression)
    || expression.kind === SyntaxKind.TrueKeyword || expression.kind === SyntaxKind.FalseKeyword || expression.kind === SyntaxKind.NullKeyword
    || (isArrayLiteralExpression(expression) && !expression.elements.length)
    || (isObjectLiteralExpression(expression) && !expression.properties.length);
}

/**
 * Finds the type of the value of an accessor: the one an input accepts before its `transform`, the one an output
 * dispatches or a model holds.
 *
 * @param type - The type of the accessor (`InputSignal<string>`, `Aliased<InputSignal<string>, 'label'>`, `Output<Item>`).
 * @param checker - The type checker of the library.
 * @param names - The names of the types holding the value.
 * @returns The type, `undefined` when the accessor has another type.
 */
export function findValueType(type: Type, checker: TypeChecker, ...names: string[]): Type | undefined {
  const { aliasSymbol, aliasTypeArguments } = type;
  if (aliasTypeArguments && names.includes(aliasSymbol!.name)) {
    return aliasTypeArguments[aliasTypeArguments.length - 1];
  }

  if (aliasSymbol?.name === 'Aliased') {
    return findValueType(aliasTypeArguments![0], checker, ...names);
  }

  if (names.includes(type.symbol?.name)) {
    return checker.getTypeArguments(type as TypeReference)[0];
  }

  // A signal the library gives an alias of its own: the value reading it gives
  return checker.getSignaturesOfType(type, SignatureKind.Call)[0]?.getReturnType();
}

/**
 * Writes a type, whole and by the names of its aliases, but the ones of a union of literals (`'small' | 'large'`), whose
 * values the tools offer, also when it accepts any other string (`LiteralUnion` of `@xaendar/types`).
 *
 * @param type - The type.
 * @param checker - The type checker of the library.
 * @returns The type.
 */
function writeType(type: Type, checker: TypeChecker): string {
  const flags = TypeFormatFlags.NoTruncation | TypeFormatFlags.UseSingleQuotesForStringLiteralType;
  const members = type.isUnion() ? type.types : [];
  const literals = members.filter(member => member.isLiteral() || member.flags & TypeFlags.TemplateLiteral);
  const others = members.filter(member => !literals.includes(member));
  // `string & {}`, which takes any string while `string & { brand: 'id' }` does not
  if (literals.length && others.length === 1 && others[0].isIntersection() && checker.isTypeAssignableTo(checker.getStringType(), others[0])) {
    return [...literals.map(literal => checker.typeToString(literal, undefined, flags)), 'string'].join(' | ');
  }

  return checker.typeToString(type, undefined, flags | (literals.length && !others.length ? TypeFormatFlags.InTypeAlias : 0));
}
