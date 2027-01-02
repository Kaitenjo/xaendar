import { slice, toKebabCase } from '@xaendar/common';
import { acceptsShadowRoot, isValidCustomElementName, toModelChangeEvent } from '@xaendar/internals';
import { CallExpression, ClassDeclaration, ClassLikeDeclaration, CompilerOptions, Decorator, EntityName, EnumDeclaration, Expression, forEachChild, FunctionDeclaration, getCombinedModifierFlags, getDecorators, getNameOfDeclaration, Identifier, InterfaceDeclaration, isArrayLiteralExpression, isArrowFunction, isBlock, isCallExpression, isClassDeclaration, isClassLike, isDecorator, isEnumDeclaration, isExportAssignment, isExportDeclaration, isFunctionDeclaration, isFunctionExpression, isFunctionLike, isIdentifier, isImportDeclaration, isImportTypeNode, isInterfaceDeclaration, isLiteralTypeNode, isMethodDeclaration, isNamedExports, isNamedImports, isNamespaceImport, isObjectLiteralExpression, isPropertyAssignment, isPropertyDeclaration, isQualifiedName, isShorthandPropertyAssignment, isSourceFile, isStringLiteral, isStringLiteralLike, isTypeAliasDeclaration, isTypeQueryNode, isTypeReferenceNode, isVariableStatement, ModifierFlags, ModifierLike, Node, NodeArray, ObjectLiteralElementLike, ObjectLiteralExpression, PropertyAssignment, PropertyDeclaration, ShorthandPropertyAssignment, SourceFile, Statement, StringLiteralLike, SyntaxKind, TypeAliasDeclaration, TypeNode, TypeParameterDeclaration, VariableStatement } from 'typescript';
import { toStringLiteral } from '../../generator/utils/generator/generator.utils';
import { ComponentPropertyMetadataWithSpan } from '../../models/component-property-metadata-with-span/component-property-metadata-with-span.model';
import { ComponentPropertyMetadata } from '../../type-checker/models/component-property-metadata/component-property-metadata.model';
import type { ClassDecoratorNode } from '../../types/class-decorator-node.type';
import type { ClassTypeParameter } from '../../types/class-type-parameter.type';
import type { CollectedBindings } from '../../types/collected-bindings.type';
import type { ComponentContentTemplateMetadata } from '../../types/component-content-template-metadata.type';
import type { ComponentDeclaration } from '../../types/component-declaration.type';
import type { ComponentEventMetadata } from '../../types/component-event-metadata.type';
import { ComponentMetadata } from '../../types/component-metadata.type';
import type { ComponentOrDirectiveMetadata } from '../../types/component-or-directive-metadata.type';
import type { DirectiveDeclaration } from '../../types/directive-declaration.type';
import { DirectiveMetadata } from '../../types/directive-metadata.type';
import type { HostDirectiveSource } from '../../types/host-directive-source.type';
import type { LibraryComponentMetadata } from '../../types/library-component-metadata.type';
import type { LibraryDirectiveMetadata } from '../../types/library-directive-metadata.type';
import type { MemberDeclaration } from '../../types/member-declaration.type';
import type { ResolvedClass } from '../../types/resolved-class.type';
import type { ScopedExpression } from '../../types/scoped-expression.type';
import type { ClassDeclarationWithName } from '../../types/typescript-decorator-nodes/class-declaration-with-name.type';
import type { DirectiveDecorator } from '../../types/typescript-decorator-nodes/directive-decorator.type';
import type { EventDecorator } from '../../types/typescript-decorator-nodes/event-decorator.type';
import type { PropertyDecorator } from '../../types/typescript-decorator-nodes/property-decorator.type';
import type { WebComponentDecorator } from '../../types/typescript-decorator-nodes/web-component-decorator.type';
import type { WebComponentError } from '../../types/web-component-error.type';
import { findOption, findUnnamedOption, getOptionName, getOptionValue, getStringOption, unwrapOption } from '../decorator-options/decorator-options.utils';
import { getNativeClassMembers, getNativeClassOfTag, HTML_ELEMENT } from '../dom-members/dom-members.utils';
import { addHostDirectiveBindings, checkHostDirectives, describeUnreadableHostDirectives, hasHostDirectives } from '../host-directives/host-directives.utils';
import { readLibraryClass } from '../package-libraries/package-libraries.utils';
import { DEFAULT_COMPILER_OPTIONS, findUnresolvedBase, getBaseClassExpression, getClassMembers, isCustomElementOfCall, readDecoratorPath, resolveClassChain, resolveExportedClass, resolveModulePath } from '../resolve-declaration/resolve-declaration.utils';
import { toTypeCheckModuleSpecifier } from '../symbol-imports/symbol-imports.utils';

/**
 * Extracts component metadata from a source file by parsing decorators.
 * By default, it reads the source file and extracts metadata for the specified component class.
 *
 *
 * @param sourceFile - The source file declaring the components.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @returns The metadata of every component declared in the file, keyed by class name, or `undefined`
 *   if the `@WebComponent` decorator of a component doesn't declare a literal selector and template url (or tag it
 *   extends, for a customized built-in element, which may render no template).
 * @throws If two properties of a component resolve to the same name.
 */
export async function extractComponentsMetadataFromSourceFile(sourceFile: SourceFile, compilerOptions?: CompilerOptions): Promise<Map<string, ComponentMetadata> | undefined> {
  const metadatas = new Map<string, ComponentMetadata>();

  const declarations = getWebComponentDeclarations(sourceFile);
  for (let i = 0; i < declarations.length; i++) {
    const { klass, decorator } = declarations[i];
    const { selector, styleUrls, templateUrl, clientOnly, extends: extended } = extractMetadaFromDecorator(decorator);
    // Only a customized built-in element may render no template
    if (!selector || (!templateUrl && !extended)) {
      return;
    }

    const className = klass.name.text;
    const bindings = extractBindingsMetadata(klass, sourceFile, 'component', compilerOptions);
    addHostDirectiveBindings(bindings, collectHostDirectiveSources({ sourceFile, declaration: klass }, decorator, compilerOptions), compilerOptions, directive => extractHostDirectiveBindings(directive, compilerOptions));
    const metadata: ComponentMetadata = {
      type: 'component',
      className,
      modulePath: sourceFile.fileName,
      selector,
      ...bindings,
      typescriptNodes: declarations[i]
    };

    if (templateUrl) {
      metadata.templateUrl = templateUrl;
    }

    if (styleUrls) {
      metadata.styleUrls = styleUrls;
    }

    if (extended) {
      metadata.extends = extended;
    }

    const typeParameters = extractTypeParameters(klass);
    if (typeParameters) {
      metadata.typeParameters = typeParameters;
    }

    const exportName = findExportedName(klass, className, sourceFile);
    if (exportName && exportName !== className) {
      metadata.exportName = exportName;
    }

    if (clientOnly) {
      metadata.clientOnly = clientOnly;
    }

    metadatas.set(className, metadata);
  }

  return metadatas;
}

/**
 * Finds what the build and the editor warn of in the components of a source file: the inputs named like an attribute
 * every element reflects (see {@link findReflectedInputs}) and the base classes the compiler cannot read (see
 * {@link reportUnreadableBase}).
 *
 * @param sourceFile - The source file declaring the components.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @returns The warnings.
 */
export function findWebComponentWarnings(sourceFile: SourceFile, compilerOptions?: CompilerOptions): WebComponentError[] {
  const warnings = findReflectedInputs(sourceFile);
  const declarations = getWebComponentDeclarations(sourceFile);
  for (let i = 0; i < declarations.length; i++) {
    reportUnreadableBase(warnings, { sourceFile, declaration: declarations[i].klass }, compilerOptions);
  }

  return warnings;
}

/**
 * Reports a base class of a component the compiler cannot read, as the one a mixin of a compiled package returns, which has
 * a declaration alone, or a class or another: what it declares is unknown, so a binding of an input of it would write an
 * attribute, and a method named like a global (`close`) would not hide it in the template.
 *
 * @param warnings - The warnings, filled.
 * @param klass - The class of the component, with the file declaring it.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 */
function reportUnreadableBase(warnings: WebComponentError[], klass: ResolvedClass, compilerOptions: CompilerOptions | undefined): void {
  // ! is a safe assertion: the chain holds the class itself
  const base = findUnresolvedBase(resolveClassChain(klass, compilerOptions).at(-1)!, compilerOptions);
  if (base?.unreadable) {
    const { sourceFile, declaration } = klass;
    const className = declaration.name!.text;
    // ! is a safe assertion: a class extending nothing has no base class to resolve
    reportAt(warnings, sourceFile, `The compiler cannot read ${base.expression.getText(base.sourceFile)}, a base class of ${className}: the inputs and the events it declares are unknown to the templates, and so are its members named like a global (close, open). Declare them in ${className}, in another base class or in a host directive`, getBaseClassExpression(declaration)!);
  }
}

/**
 * The attributes every HTML element reflects as properties of `HTMLElement`, the `aria-*` ones apart: an input of a
 * component with one of these names takes the binding of the template, which then no longer writes the attribute.
 */
const REFLECTED_ATTRIBUTES: ReadonlySet<string> = new Set(['id', 'title', 'hidden', 'lang', 'dir', 'tabindex', 'slot', 'inert', 'accesskey', 'autocapitalize', 'autofocus', 'draggable', 'spellcheck', 'translate', 'popover', 'nonce']);

/**
 * Finds the inputs of the components of a source file bound by the name of an attribute `HTMLElement` reflects (`id`,
 * `title`, `hidden`, `tabIndex`, `aria-label`, `ariaLabel`…), by their name or by their alias: a template binding that
 * name on the element of the component sets the input, so the native attribute is written from outside with `attr.`.
 * Only the inputs the class itself declares are reported, where they are declared.
 *
 * @param sourceFile - The source file declaring the components.
 * @returns A warning on the name or on the alias of each such input.
 */
export function findReflectedInputs(sourceFile: SourceFile): WebComponentError[] {
  const warnings = new Array<WebComponentError>();
  const declarations = getWebComponentDeclarations(sourceFile);
  for (let i = 0; i < declarations.length; i++) {
    const { klass } = declarations[i];
    const { members } = klass;
    for (let j = 0; j < members.length; j++) {
      const member = members[j];
      if (!isPropertyDeclaration(member) || !isIdentifier(member.name)) {
        continue;
      }

      const nameNode = member.name;

      let required = false;
      const decorator = member.modifiers?.find((modifier): modifier is PropertyDecorator => {
        const result = isPropertyDecorator(modifier, sourceFile);
        required = !!result.required;
        return result.decorator;
      });
      if (!decorator) {
        continue;
      }

      const alias = findAliasLiteral(decorator, required);
      const bound = alias?.text ?? nameNode.text;
      const attribute = toReflectedAttribute(bound);
      if (attribute) {
        reportAt(warnings, sourceFile, `The input "${bound}" of ${klass.name.text} has the name of an attribute every element reflects: ${bound}="…" on its element sets the input, so the native attribute is written with attr.${attribute}="…"`, alias ?? nameNode);
      }
    }
  }

  return warnings;
}

/**
 * Gives the attribute `HTMLElement` reflects a name an input is bound with stands for, compared without case: the
 * attribute itself, or the `aria-*` attribute of an ARIA property (`ariaLabel`).
 *
 * @param name - The name the input is bound with.
 * @returns The attribute, `undefined` when the name is not one of them.
 */
function toReflectedAttribute(name: string): string | undefined {
  const lowerCase = name.toLowerCase();
  if (REFLECTED_ATTRIBUTES.has(lowerCase) || lowerCase.startsWith('aria-')) {
    return lowerCase;
  }

  return /^aria[A-Z]/.test(name) ? `aria-${lowerCase.slice(4)}` : undefined;
}

/**
 * Records the components the compiler gives no template, since only a class declared with a name at the top level of its
 * file gets one: the ones a function, a block or an expression declares, or with no name, whose elements would throw as
 * they connect. A customized built-in element without template needs none, wherever it is declared.
 *
 * @param errors - The errors, filled.
 * @param sourceFile - The source file declaring the components.
 * @param declarations - The components of the file the compiler gives their template.
 */
function reportUncompiledClasses(errors: WebComponentError[], sourceFile: SourceFile, declarations: readonly ComponentDeclaration[]): void {
  const compiled = new Set(declarations.map(({ decorator }) => decorator));
  for (const decorator of getWebComponentDecorators(sourceFile)) {
    const argument = decorator.expression.arguments[0];
    const options = argument && unwrapOption(argument);
    const rendersNothing = options && isObjectLiteralExpression(options) && findOption(options, 'extends') && !findOption(options, 'templateUrl');
    if (!compiled.has(decorator) && !rendersNothing) {
      const { name } = decorator.parent as ClassLikeDeclaration;
      reportAt(errors, sourceFile, `${name?.text ?? 'A component without a name'} must be declared with a name at the top level of a file ending with .xd.component.ts: the compiler gives no template to a class declared inside a function, a block or an expression`, name ?? decorator);
    }
  }
}

/**
 * Records an error of a `@WebComponent`, spanning the node it is about.
 *
 * @param errors - The errors, filled.
 * @param sourceFile - The source file declaring the component.
 * @param message - The description of the error.
 * @param node - The node the error is about.
 */
function reportAt(errors: WebComponentError[], sourceFile: SourceFile, message: string, node: Node): void {
  errors.push({ message, span: { start: node.getStart(sourceFile), end: node.getEnd() } });
}

/**
 * Finds the `@WebComponent` declarations of a source file that the plugin cannot compile, as it reads them
 * from the source code: a component declared in a file not following the component convention, whose
 * `selector`, `extends`, `templateUrl` or `styleUrl` is not a string literal (`selector` is required, and so is
 * `templateUrl` without `extends`), whose `selector` is not a valid custom element name, or whose `ssr` cannot be read
 * (see {@link findSsrError}) or is declared in a project that does not render on the server, or with two inputs a
 * template binds by the same name (see {@link reportInputConflicts}), or one whose class gets no template for where it is
 * declared (see {@link reportUncompiledClasses}). The build and the editor report the same errors.
 *
 * A customized built-in element (`extends`) names the tag of a native element, renders a template only when the tag
 * accepts a shadow root, has a stylesheet only with a template, and extends `customElementOf` of the class of its tag
 * (`CustomElement` for a tag whose class is `HTMLElement`): a component extending `customElementOf` of another class
 * declares `extends` (see {@link findNativeClassError}).
 *
 * @param sourceFile - The source file declaring the components.
 * @param componentFile - Whether the file follows the component convention (`.xd.component.ts`).
 * @param ssr - Whether the project renders on the server: `false` rejects the `ssr` option, `undefined` when it is not known.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @returns One error per component or option that cannot be compiled, or `undefined` when there is none.
 */
export function findWebComponentErrors(sourceFile: SourceFile, componentFile: boolean, ssr?: boolean, compilerOptions: CompilerOptions = DEFAULT_COMPILER_OPTIONS): WebComponentError[] {
  const errors = new Array<WebComponentError>;

  const declarations = getWebComponentDeclarations(sourceFile);
  for (let i = 0; i < declarations.length; i++) {
    const { klass, decorator } = declarations[i];
    const className = klass.name.text;
    if (!componentFile) {
      reportAt(errors, sourceFile, `${className} must be declared in a file ending with .xd.component.ts`, klass.name);
      continue;
    }

    const argument = decorator.expression.arguments[0];
    const options = argument && unwrapOption(argument);
    if (!options || !isObjectLiteralExpression(options)) {
      reportAt(errors, sourceFile, `The options of @WebComponent in ${className} must be an object literal`, argument ?? decorator.expression.expression);
      continue;
    }

    const unnamed = findUnnamedOption(options);
    if (unnamed) {
      reportAt(errors, sourceFile, `The options of @WebComponent in ${className} must be written one by one: the compiler reads them from the source, never through a spread or a computed name`, unnamed);
    }

    reportHostDirectiveOptions(errors, sourceFile, className, findOption(options, 'hostDirectives'));
    reportInputOptions(errors, sourceFile, klass);
    reportInputConflicts(errors, sourceFile, klass, compilerOptions);

    let selector = false;
    let templateUrl: ObjectLiteralElementLike | undefined;
    let styleUrl: ObjectLiteralElementLike | undefined;
    let extendsOption: ObjectLiteralElementLike | undefined;
    // The tag the component extends, once it is known to be the one of a native element
    let extended: string | undefined;
    for (let j = 0; j < options.properties.length; j++) {
      const property = options.properties[j];
      const name = getOptionName(property);
      if (!(isPropertyAssignment(property) || isShorthandPropertyAssignment(property)) || name === undefined) {
        continue;
      }

      if (name === 'ssr') {
        // Without the HTML of the server the option has nothing to act on, as the @hydrate and @client blocks
        const error = ssr === false ? `The ssr option of ${className} is only for a project rendering on the server: declare "ssr" in its xaendar.json, or remove the option` : findSsrError(property, className);
        if (error) {
          reportAt(errors, sourceFile, error, property);
        }
        continue;
      }

      switch (name) {
        case 'selector':
          selector = true;
          break;
        case 'templateUrl':
          templateUrl = property;
          break;
        case 'styleUrl':
          styleUrl = property;
          reportStyleUrl(errors, sourceFile, className, property);
          continue;
        case 'extends':
          extendsOption = property;
          break;
        default:
          continue;
      }

      // A shorthand property ({ selector }) reads a variable
      const literal = isPropertyAssignment(property) ? getStringOption(unwrapOption(property.initializer)) : undefined;
      if (!literal) {
        reportAt(errors, sourceFile, `The ${name} option of ${className} must be a string literal`, isPropertyAssignment(property) ? property.initializer : property);
      } else if (name === 'selector' && !isValidCustomElementName(literal.text)) {
        reportAt(errors, sourceFile, `Invalid custom element name "${literal.text}" in component ${className}`, literal);
      } else if (name === 'extends') {
        const error = findExtendsError(literal.text, className);
        error ? reportAt(errors, sourceFile, error, literal) : extended = literal.text;
      }
    }

    if (!selector) {
      reportAt(errors, sourceFile, `The selector option of ${className} must be a string literal`, decorator.expression.expression);
    }

    // A customized built-in element may render no template, an autonomous one always renders one
    if (!templateUrl && !extendsOption) {
      reportAt(errors, sourceFile, `The templateUrl option of ${className} must be a string literal`, decorator.expression.expression);
    }

    if (extended && !acceptsShadowRoot(extended)) {
      reportShadowOptions(errors, sourceFile, className, extended, templateUrl, styleUrl);
    } else if (extendsOption && styleUrl && !templateUrl) {
      reportAt(errors, sourceFile, `The styleUrl option of ${className} styles its template, which it does not declare: add templateUrl, or remove styleUrl`, styleUrl);
    }

    if (!extendsOption || extended) {
      const error = findNativeClassError({ sourceFile, declaration: klass }, extended, compilerOptions);
      // ! is a safe assertion: a class extending nothing has no native class to disagree with
      if (error) {
        reportAt(errors, sourceFile, error, getBaseClassExpression(klass)!);
      }
    }
  }

  reportUncompiledClasses(errors, sourceFile, declarations);
  return errors;
}

/**
 * Reports what the compiler cannot read in the `hostDirectives` of a component (see `describeUnreadableHostDirectives`).
 *
 * @param errors - The errors, filled.
 * @param sourceFile - The source file declaring the component.
 * @param className - The name of the class of the component.
 * @param option - The `hostDirectives` option, if any.
 */
function reportHostDirectiveOptions(errors: WebComponentError[], sourceFile: SourceFile, className: string, option: ObjectLiteralElementLike | undefined): void {
  const problems = describeUnreadableHostDirectives(option, className);
  for (let i = 0; i < problems.length; i++) {
    reportAt(errors, sourceFile, problems[i][0], problems[i][1]);
  }
}

/**
 * Reports a `styleUrl` the plugin cannot read: neither a string literal nor an array literal of string literals, an
 * empty array, or an array listing a file twice.
 *
 * @param errors - The errors, filled.
 * @param sourceFile - The source file declaring the component.
 * @param className - The name of the class of the component.
 * @param property - The `styleUrl` option.
 */
function reportStyleUrl(errors: WebComponentError[], sourceFile: SourceFile, className: string, property: PropertyAssignment | ShorthandPropertyAssignment): void {
  const value = isPropertyAssignment(property) ? unwrapOption(property.initializer) : undefined;
  if (getStringOption(value)) {
    return;
  }

  if (!value || !isArrayLiteralExpression(value)) {
    reportAt(errors, sourceFile, `The styleUrl option of ${className} must be a string literal, or an array literal of string literals`, value ?? property);
    return;
  }

  if (!value.elements.length) {
    reportAt(errors, sourceFile, `The styleUrl option of ${className} lists no stylesheet: remove it, or list one`, value);
    return;
  }

  const seen = new Set<string>();
  for (let i = 0; i < value.elements.length; i++) {
    const element = unwrapOption(value.elements[i]);
    if (!isStringLiteralLike(element)) {
      reportAt(errors, sourceFile, `The styleUrl option of ${className} must list string literals`, element);
    } else if (seen.has(element.text)) {
      reportAt(errors, sourceFile, `The styleUrl option of ${className} lists ${element.text} twice`, element);
    } else {
      seen.add(element.text);
    }
  }
}

/**
 * Reads the paths of the stylesheets of a component from its `styleUrl`: a string literal, or an array literal of string
 * literals.
 *
 * @param initializer - The value of the option.
 * @returns The paths, in their order, `undefined` when the option cannot be read (see {@link reportStyleUrl}).
 */
function readStyleUrls(initializer: Expression): readonly string[] | undefined {
  const value = unwrapOption(initializer);
  if (isStringLiteralLike(value)) {
    return [value.text];
  }

  const elements = isArrayLiteralExpression(value) ? value.elements.map(unwrapOption) : undefined;
  if (!elements?.length || !elements.every(isStringLiteralLike)) {
    return undefined;
  }

  return elements.map(element => (element as StringLiteralLike).text);
}

/**
 * Tells why the `extends` option of a component does not name the tag of a native HTML element.
 *
 * @param tagName - The tag the option names.
 * @param className - The name of the class of the component, for the message.
 * @returns The error, `undefined` for the tag of a native element.
 */
function findExtendsError(tagName: string, className: string): string | undefined {
  if (isValidCustomElementName(tagName, false)) {
    return `The extends option of ${className} names <${tagName}>, a custom element: it names the tag of the native element ${className} extends, e.g. extends: 'button'`;
  }

  return getNativeClassOfTag(tagName) ? undefined : `The extends option of ${className} names <${tagName}>, which is not a native HTML element: it names the tag of the native element ${className} extends, e.g. extends: 'button'`;
}

/**
 * Reports the `templateUrl` and the `styleUrl` of a customized built-in element whose tag accepts no shadow root
 * (`button`, `input`, `li`…): it renders no template, and has nothing to style.
 *
 * @param errors - The errors, filled.
 * @param sourceFile - The source file declaring the component.
 * @param className - The name of the class of the component.
 * @param tagName - The tag it extends.
 * @param options - The `templateUrl` and the `styleUrl` options, the ones it declares.
 */
function reportShadowOptions(errors: WebComponentError[], sourceFile: SourceFile, className: string, tagName: string, ...options: Array<ObjectLiteralElementLike | undefined>): void {
  for (let i = 0; i < options.length; i++) {
    const option = options[i];
    if (option) {
      reportAt(errors, sourceFile, `<${tagName}> accepts no shadow root: ${className}, extending it, renders no template and has no stylesheet, its content being the one its tag holds. Remove ${option.name!.getText(sourceFile)}`, option);
    }
  }
}

/**
 * Tells why the class a component extends is not the one its `extends` option asks for: the class `customElementOf`
 * creates on the class of the tag, which is `CustomElement` for a tag whose class is `HTMLElement`, or `CustomElement`
 * for an autonomous custom element. The chain of the classes is followed up to `customElementOf(…)` or `CustomElement`.
 *
 * @param klass - The class of the component, with the file declaring it.
 * @param extended - The tag the component extends, `undefined` for an autonomous custom element.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @returns The error, `undefined` when the classes match, or when the chain cannot be read.
 */
function findNativeClassError(klass: ResolvedClass, extended: string | undefined, compilerOptions: CompilerOptions): string | undefined {
  const native = findNativeClass(klass, compilerOptions);
  if (!native) {
    return undefined;
  }

  const className = klass.declaration.name!.text;

  if (!extended) {
    return native === HTML_ELEMENT ? undefined : `${className} extends customElementOf(${native}): declare the tag of the native element it extends with the extends option of @WebComponent, e.g. extends: 'button'`;
  }

  const expected = getNativeClassOfTag(extended)!;
  if (native === expected) {
    return undefined;
  }

  const fix = expected === HTML_ELEMENT ? 'CustomElement' : `customElementOf(${expected})`;
  return `${className} extends <${extended}>, whose class is ${expected}, but its class extends ${native === HTML_ELEMENT ? 'CustomElement' : `customElementOf(${native})`}: extend ${fix}`;
}

/**
 * Finds the native class a component extends, following the chain of its classes up to `customElementOf(…)` of
 * `@xaendar/core`, which gives it, or to `CustomElement`, which extends `HTMLElement`.
 *
 * @param klass - The class of the component, with the file declaring it.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @returns The name of the native class, `undefined` when the chain cannot be followed up to it.
 */
export function findNativeClass(klass: ResolvedClass, compilerOptions: CompilerOptions | undefined): string | undefined {
  const base = findUnresolvedBase(resolveClassChain(klass, compilerOptions).at(-1)!, compilerOptions);
  return base && readNativeClass(base);
}

/**
 * Reads the native class the last class of a chain extends: the argument of `customElementOf(…)` of
 * `@xaendar/core`, or `HTMLElement`, which `CustomElement` extends.
 *
 * @param base - The expression the base class comes from, with its file (see `findUnresolvedBase`).
 * @returns The name of the native class, `undefined` when the expression names another class.
 */
function readNativeClass({ expression, sourceFile }: ScopedExpression): string | undefined {
  if (isIdentifier(expression)) {
    return expression.text === HTML_ELEMENT ? HTML_ELEMENT : undefined;
  }

  if (!isCallExpression(expression) || !isCustomElementOfCall(expression, sourceFile)) {
    return undefined;
  }

  const [base] = expression.arguments;
  return base && isIdentifier(base) ? base.text : undefined;
}

/**
 * Finds the host directives of the components of a source file that the runtime would reject when the class is
 * registered, the ones the components inherit included (see `checkHostDirectives`): a directive declared twice along
 * the chain of classes, an input or an event a directive does not declare, an input exposed with the name of an input or
 * of a member of the component or of another exposed input, an event exposed with the name of an event of the component
 * or of another exposed event. A problem of a declaration of the component is reported on it, one of an ancestor on the
 * name of the class. The build and the editor report the same errors.
 *
 * @param sourceFile - The source file declaring the components.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes and the
 *   directives are resolved.
 * @returns One error per problem found.
 */
export function findHostDirectiveErrors(sourceFile: SourceFile, compilerOptions?: CompilerOptions): WebComponentError[] {
  const errors = new Array<WebComponentError>();
  const declarations = getWebComponentDeclarations(sourceFile);
  for (let i = 0; i < declarations.length; i++) {
    const { klass, decorator } = declarations[i];
    const resolved: ResolvedClass = { sourceFile, declaration: klass };
    const sources = collectHostDirectiveSources(resolved, decorator, compilerOptions);
    if (!sources.some(source => hasHostDirectives(source.decorator))) {
      continue;
    }

    // Two inputs named alike are an error of findWebComponentErrors
    const component = Object.assign(extractBindingsMetadata(klass, sourceFile, 'component', compilerOptions, ignoreConflict), { className: klass.name.text, members: collectMemberNames(resolved, compilerOptions) });
    checkHostDirectives(sources, component, compilerOptions, directive => extractHostDirectiveBindings(directive, compilerOptions), (message, node) => reportAt(errors, sourceFile, message, node ?? klass.name));
  }

  return errors;
}

/**
 * Collects the `@WebComponent` decorators of a component and of its ancestors, which declare the host directives the
 * component has: the ones of the ancestors first, as the runtime applies them. Base classes that can't be resolved are
 * skipped, as their accessors are.
 *
 * @param klass - The class of the component, with the file declaring it.
 * @param decorator - Its `@WebComponent` decorator.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @returns The decorators, the one of the component last.
 */
function collectHostDirectiveSources(klass: ResolvedClass, decorator: WebComponentDecorator, compilerOptions: CompilerOptions | undefined): HostDirectiveSource[] {
  const sources = new Array<HostDirectiveSource>();
  const chain = resolveClassChain(klass, compilerOptions);
  for (let i = chain.length - 1; i > 0; i--) {
    const { sourceFile, declaration } = chain[i];
    const inherited = findClassDecorator<WebComponentDecorator>(declaration, 'WebComponent', sourceFile);
    if (inherited) {
      sources.push({ sourceFile, decorator: inherited, own: false });
    }
  }

  sources.push({ sourceFile: klass.sourceFile, decorator, own: true });
  return sources;
}

/**
 * Collects the names of the instance members of a class and of its ancestors that can be resolved: fields, accessors and
 * methods, which an accessor the runtime defines on the prototype for an exposed input would hide, or be hidden by.
 *
 * @param klass - The class, with the file declaring it.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @returns The names.
 */
function collectMemberNames(klass: ResolvedClass, compilerOptions: CompilerOptions | undefined): Set<string> {
  const names = new Set<string>();
  const chain = resolveClassChain(klass, compilerOptions);
  for (let i = 0; i < chain.length; i++) {
    addOwnMemberNames(chain[i].declaration, names);
  }

  addGlobalBaseMembers(chain.at(-1)!, names, compilerOptions);
  return names;
}

/**
 * Adds the names of the instance members a class declares itself: fields, accessors and methods.
 *
 * @param declaration - The class.
 * @param names - The names of the members, filled in place.
 */
function addOwnMemberNames(declaration: ClassLikeDeclaration, names: Set<string>): void {
  const members = getClassMembers(declaration);
  for (let i = 0; i < members.length; i++) {
    const member = members[i];
    const name = member.name;
    if (name && (isIdentifier(name) || isStringLiteral(name)) && !(getCombinedModifierFlags(member) & ModifierFlags.Static)) {
      names.add(name.text);
    }
  }
}

/**
 * Adds the members of the global class the last class of a chain extends, which no declaration of a class gives: the
 * ones of `HTMLElement` (`id`, `title`, `hidden`…), extended by `CustomElement`, or the ones of the class of the native
 * element `customElementOf(…)` extends (`HTMLButtonElement`: `disabled`, `value`…), along with the ones of
 * `CustomElement`, whose code the class it creates shares, so that an input exposed with their name is reported as the
 * runtime rejects it.
 *
 * @param klass - The last class of the chain that could be resolved, with the file declaring it.
 * @param names - The names of the members, filled in place.
 * @param compilerOptions - Project compiler options, driving how the module of `CustomElement` is resolved.
 */
function addGlobalBaseMembers(klass: ResolvedClass, names: Set<string>, compilerOptions: CompilerOptions | undefined): void {
  const base = findUnresolvedBase(klass, compilerOptions);
  const native = base && readNativeClass(base);
  if (!native) {
    return;
  }

  for (const name of getNativeClassMembers(native)) {
    names.add(name);
  }

  const customElement = isCustomElementOfCall(base.expression, base.sourceFile) ? resolveCustomElement(base.sourceFile, compilerOptions) : undefined;
  if (customElement) {
    addOwnMemberNames(customElement.declaration, names);
  }
}

/**
 * Resolves `CustomElement` of `@xaendar/core`, which exports `customElementOf` too, for a file.
 *
 * @param sourceFile - The file.
 * @param compilerOptions - Project compiler options, driving how the module is resolved.
 * @returns The class with the file declaring it, `undefined` when it cannot be resolved.
 */
function resolveCustomElement(sourceFile: SourceFile, compilerOptions = DEFAULT_COMPILER_OPTIONS): ResolvedClass | undefined {
  const path = resolveModulePath('@xaendar/core', sourceFile.fileName, compilerOptions);
  return path ? resolveExportedClass(path, 'CustomElement', compilerOptions) : undefined;
}

/**
 * Returns the components declared in a source file, with their `@WebComponent` decorator.
 *
 * @param sourceFile - The source file.
 * @returns The classes and their decorators, in the order they are declared.
 */
export function getWebComponentDeclarations(sourceFile: SourceFile): ComponentDeclaration[] {
  return getDecoratedClassDeclarations<WebComponentDecorator>(sourceFile, 'WebComponent');
}

/**
 * Returns every `@WebComponent` decorator of a source file, at any depth: the ones of the classes a function declares, or
 * with no name, too, which {@link getWebComponentDeclarations} leaves out, since the compiler gives them no template: only
 * a customized built-in element without one is accepted there (see {@link reportUncompiledClasses}).
 *
 * @param sourceFile - The source file.
 * @returns The decorators, in the order they are written.
 */
export function getWebComponentDecorators(sourceFile: SourceFile): WebComponentDecorator[] {
  const decorators = new Array<WebComponentDecorator>();
  const visit = (node: Node): void => {
    const decorator = isClassLike(node) ? findClassDecorator<WebComponentDecorator>(node, 'WebComponent', sourceFile) : undefined;
    if (decorator) {
      decorators.push(decorator);
    }

    forEachChild(node, visit);
  };
  visit(sourceFile);
  return decorators;
}

/**
 * Returns the directives declared in a source file, with their `@Directive` decorator.
 *
 * @param sourceFile - The source file.
 * @returns The classes and their decorators, in the order they are declared.
 */
export function getDirectiveDeclarations(sourceFile: SourceFile): DirectiveDeclaration[] {
  return getDecoratedClassDeclarations<DirectiveDecorator>(sourceFile, 'Directive');
}

/**
 * Describes a selector of a component or directive already used by another one: the same message for the build and for
 * the editor.
 *
 * @param metadata - The metadata of the component or directive claiming the selector.
 * @param owner - The class already using the selector, and the file declaring it.
 * @returns The message.
 */
export function describeSelectorConflict({ className, selector, type, modulePath }: Pick<ComponentOrDirectiveMetadata, 'className' | 'selector' | 'type' | 'modulePath'>, owner: { className: string, ownerFile: string }): string {
  return type === 'directive'
    ? `Selector "${selector}" of directive "${className}" - ${modulePath} is already used by directive "${owner.className}" - ${owner.ownerFile}. Directive selectors must be unique.`
    : `Selector "${selector}" of component "${className}" - ${modulePath} is already used by component "${owner.className}" - ${owner.ownerFile}. Custom element names must be unique.`;
}

/**
 * Finds what makes the `ssr` option of a `@WebComponent` unreadable for the plugin, which has to know at compile time
 * whether a component renders only in the browser: `ssr` must be an object literal, `render` the literal `false` and,
 * next to it, `hydrate` a string literal, since the server writes it without the class of the component.
 *
 * @param property - The option.
 * @param className - The name of the component.
 * @returns The message, `undefined` when the option can be read.
 */
function findSsrError(property: ObjectLiteralElementLike, className: string): string | undefined {
  const ssr = isPropertyAssignment(property) ? unwrapOption(property.initializer) : undefined;
  if (!ssr || !isObjectLiteralExpression(ssr) || findUnnamedOption(ssr)) {
    return `The ssr option of ${className} must be an object literal, its options written one by one`;
  }

  const render = findOption(ssr, 'render');
  if (!render) {
    return undefined;
  }

  if (!isPropertyAssignment(render) || unwrapOption(render.initializer).kind !== SyntaxKind.FalseKeyword) {
    return `The ssr.render option of ${className} must be the literal false`;
  }

  const hydrate = findOption(ssr, 'hydrate');
  return hydrate && !getStringOption(getOptionValue(hydrate)) ? `The ssr.hydrate option of ${className} must be a string literal next to ssr.render` : undefined;
}

/**
 * Extracts directive metadata from a source file by parsing decorators.
 *
 * @param sourceFile - The source file declaring the directives.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @returns The metadata of every directive declared in the file, keyed by class name, or `undefined`
 *   if the `@Directive` decorator of a directive doesn't declare a literal selector.
 * @throws If two properties of a directive resolve to the same name.
 */
export async function extractDirectivesMetadataFromSourceFile(sourceFile: SourceFile, compilerOptions?: CompilerOptions): Promise<Map<string, DirectiveMetadata> | undefined> {
  const metadatas = new Map<string, DirectiveMetadata>();

  const declarations = getDirectiveDeclarations(sourceFile);
  for (let i = 0; i < declarations.length; i++) {
    const { klass, decorator } = declarations[i];
    const { selector } = extractMetadaFromDecorator(decorator);
    if (!selector) {
      return;
    }

    const className = klass.name.text;
    const metadata: DirectiveMetadata = {
      type: 'directive',
      className,
      modulePath: sourceFile.fileName,
      selector,
      ...extractBindingsMetadata(klass, sourceFile, 'directive', compilerOptions),
      typescriptNodes: declarations[i]
    };
    const typeParameters = extractTypeParameters(klass);
    if (typeParameters) {
      metadata.typeParameters = typeParameters;
    }

    const exportName = findExportedName(klass, className, sourceFile);
    if (exportName && exportName !== className) {
      metadata.exportName = exportName;
    }

    metadatas.set(className, metadata);
  }

  return metadatas;
}

/**
 * Extracts the type parameters of the class of a component or of a directive.
 *
 * @param klass - The class declaration.
 * @returns The name of each type parameter, whether it has a default type, whether it is `const` and whether it has a
 *   constraint, `undefined` when the class is not generic.
 */
function extractTypeParameters(klass: ClassDeclarationWithName): ClassTypeParameter[] | undefined {
  if (!klass.typeParameters?.length) {
    return undefined;
  }

  return klass.typeParameters.map(({ name, constraint, default: defaultType, modifiers }) => {
    const typeParameter: ClassTypeParameter = { name: name.text, hasDefault: !!defaultType };
    if (modifiers?.some(({ kind }) => kind === SyntaxKind.ConstKeyword)) {
      typeParameter.isConst = true;
    }

    if (constraint) {
      typeParameter.isConstrained = true;
    }

    return typeParameter;
  });
}

/**
 * Extracts the metadata of the `@Property`, `@Model` and `@Event` accessors of a component or a directive, inherited ones
 * included: a model is a property and an event, named after the property followed by `Change`, whose detail is its value.
 *
 * @param klass - The class declaring the accessors.
 * @param sourceFile - The source file declaring the class, used in the error messages and to reference the types of the accessors.
 * @param kind - Whether the class is a component or a directive, used in the error messages.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @param onConflict - Told of two properties resolving to the same name, the first one kept (see `onConflict` of
 *   `CollectedBindings`).
 * @returns The properties, keyed by their alias or name, and the events, keyed by name.
 * @throws If two properties resolve to the same name, without `onConflict`.
 */
function extractBindingsMetadata(klass: ClassDeclarationWithName, sourceFile: SourceFile, kind: ComponentMetadata['type'] | DirectiveMetadata['type'], compilerOptions: CompilerOptions | undefined, onConflict?: CollectedBindings['onConflict']): Pick<ComponentMetadata, 'properties' | 'events' | 'contentTemplates' | 'unknownContentTemplates'> {
  // Inherited accessors are referenced through the class too: its type exposes them, even when the base class isn't exported
  const accessorOwner = getAccessorOwnerType(klass, sourceFile);
  const bindings: CollectedBindings = { properties: new Map(), events: new Map(), contentTemplates: new Map(), unknownContentTemplates: false, onConflict };
  collectBindingsMetadata({ sourceFile, declaration: klass }, kind, accessorOwner, compilerOptions, bindings);

  const mappedProperties = new Map<string, ComponentPropertyMetadata>();
  for (const [propName, { name, type, required, alias, declaration, exposed, attribute }] of bindings.properties.entries()) {
    mappedProperties.set(propName, new ComponentPropertyMetadata(name, type, { required, alias, declaration, exposed, attribute }));
  }

  const metadata: Pick<ComponentMetadata, 'properties' | 'events' | 'contentTemplates' | 'unknownContentTemplates'> = {
    properties: mappedProperties,
    events: bindings.events
  };
  // Only a component reads templates from its content: a directive has no content of its own
  if (kind === 'component' && bindings.contentTemplates.size) {
    metadata.contentTemplates = bindings.contentTemplates;
  }

  if (kind === 'component' && bindings.unknownContentTemplates) {
    metadata.unknownContentTemplates = true;
  }

  return metadata;
}

/**
 * Collects the `@Property`, `@Model` and `@Event` accessors of a class, walking its inheritance chain: the accessors of
 * the base classes first, so that an accessor declared again by a subclass overrides the inherited one.
 *
 * A base class of a compiled library, whose declaration file keeps no decorator, gives the inputs, the events and the
 * content templates its manifest describes, its own ancestors' included. Other base classes that can't be resolved are
 * skipped, like the ones of other declaration files. A class may then read content templates the compiler does not
 * know of: through a base class that cannot be read (a mixin of a compiled package, `extends Sortable(Base)`), or a component
 * of a library whose manifest describes none.
 *
 * @param klass - The class to collect the accessors of, with the file declaring it.
 * @param kind - Whether the class is a component or a directive, used in the error messages.
 * @param accessorOwner - The type of the class the metadata are extracted for, as referenced from any file (see {@link getAccessorOwnerType}).
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @param bindings - The accessors collected so far, filled in place.
 * @throws If two properties resolve to the same name.
 */
function collectBindingsMetadata(klass: ResolvedClass, kind: ComponentMetadata['type'] | DirectiveMetadata['type'], accessorOwner: string, compilerOptions: CompilerOptions | undefined, bindings: CollectedBindings): void {
  const chain = resolveClassChain(klass, compilerOptions);
  let library: LibraryComponentMetadata | LibraryDirectiveMetadata | undefined;
  let nearest = 1;
  while (nearest < chain.length && !(library = readLibraryBase(chain[nearest]))) {
    nearest++;
  }

  if (library) {
    collectLibraryBindings(library, chain[nearest - 1], bindings);
  } else if (findUnresolvedBase(chain[nearest - 1], compilerOptions)?.unreadable) {
    bindings.unknownContentTemplates = true;
  }

  for (let i = nearest - 1; i >= 0; i--) {
    collectOwnBindingsMetadata(chain[i], kind, accessorOwner, bindings);
  }
}

/**
 * Reads what the manifest of a compiled library tells of a base class.
 *
 * @param base - The base class, with the file declaring it.
 * @returns The metadata, `undefined` for a class no manifest describes.
 */
function readLibraryBase({ sourceFile, declaration }: ResolvedClass): LibraryComponentMetadata | LibraryDirectiveMetadata | undefined {
  return declaration.name && readLibraryClass(sourceFile.fileName, declaration.name.text);
}

/**
 * Collects the inputs, the events and the content templates of a base class of a compiled library, from the manifest of
 * its package: its declaration file keeps no decorator. The types of a generic base class get the type arguments the
 * subclass extends it with (see {@link bindTypeArguments}).
 *
 * @param library - The metadata of the base class, read from the manifest.
 * @param subclass - The class extending it, with the file declaring it.
 * @param bindings - The accessors collected so far, filled in place.
 */
function collectLibraryBindings(library: LibraryComponentMetadata | LibraryDirectiveMetadata, subclass: ResolvedClass, bindings: CollectedBindings): void {
  const { properties, events, contentTemplates } = bindings;
  const bind = bindTypeArguments(library.typeParameters, subclass);
  for (const [name, { name: property, type, required, alias, exposed, attribute }] of library.properties) {
    properties.set(name, new ComponentPropertyMetadata(property, bind(type), { required, alias, exposed, attribute }));
  }

  for (const [name, { type, exposed }] of library.events) {
    events.set(name, { type: bind(type), ...(exposed && { exposed }) });
  }

  const templates = (library as LibraryComponentMetadata).contentTemplates;
  if (templates) {
    for (const [name, { type, kind }] of templates) {
      contentTemplates.set(name, { type: bind(type), kind });
    }
  }

  // A manifest describing none may be older than content templates: the base class may read any, as when used itself
  if (library.type === 'component' && !templates) {
    bindings.unknownContentTemplates = true;
  }
}

/**
 * Matches a name in the type of a binding of a library: a string literal, skipped, or an identifier not following a dot,
 * the name of a property or a tuple member (`{ Item: …}`, `[Item: …]`) excepted.
 */
const TYPE_NAME = /(['"`])(?:\\.|(?!\1)[^\\])*\1|(?<![\w$.])([A-Za-z_$][\w$]*)(?![\w$])/g;

/**
 * Makes the function giving the types of the bindings of a generic base class of a compiled library the type arguments
 * its subclass extends it with: each type parameter of the manifest becomes the argument in its place, written for any
 * file (`class Users extends AcmeList<User>`: `Item[]` becomes `import('/src/user').User[]`), or `any` when the subclass
 * gives none, as its default is not in the manifest, or gives one another file cannot reference (see {@link qualifyType}).
 *
 * @param typeParameters - The type parameters of the base class, as the manifest describes them.
 * @param subclass - The class extending it, with the file declaring it.
 * @returns The function, giving back the type unchanged for a base class that is not generic.
 */
function bindTypeArguments(typeParameters: ClassTypeParameter[] | undefined, { declaration, sourceFile }: ResolvedClass): (type: string) => string {
  if (!typeParameters?.length) {
    return type => type;
  }

  const typeArguments = declaration.heritageClauses!.find(clause => clause.token === SyntaxKind.ExtendsKeyword)!.types[0].typeArguments;
  const replacements = new Map<string, string>();
  for (let i = 0; i < typeParameters.length; i++) {
    const argument = typeArguments?.[i];
    replacements.set(typeParameters[i].name, (argument && qualifyType(argument, sourceFile, collectTypeParameterNames(declaration.typeParameters))) ?? 'any');
  }

  return type => type.replace(TYPE_NAME, (match, _quote: string | undefined, name: string | undefined, offset: number) => {
    if (name === undefined || !replacements.has(name) || (/^\s*\??:/.test(type.slice(offset + name.length)) && /[{;,([]\s*$/.test(type.slice(0, offset)))) {
      return match;
    }

    return replacements.get(name)!;
  });
}

/**
 * Collects the `@Property`, `@Model` and `@Event` accessors declared by a class itself, and its queries of content
 * templates: a model adds its property and its event of change, which share the declaration of the accessor.
 *
 * @param klass - The class declaring the accessors, with the file declaring it.
 * @param kind - Whether the class is a component or a directive, used in the error messages.
 * @param accessorOwner - The type of the class the metadata are extracted for, as referenced from any file (see {@link getAccessorOwnerType}).
 * @param bindings - The accessors collected so far, filled in place.
 * @throws If two properties resolve to the same name.
 */
function collectOwnBindingsMetadata({ sourceFile, declaration }: ResolvedClass, kind: ComponentMetadata['type'] | DirectiveMetadata['type'], accessorOwner: string, bindings: CollectedBindings): void {
  const { properties, events, contentTemplates } = bindings;
  const members = declaration.members;

  for (let i = 0; i < members.length; i++) {
    const member = members[i];
    if (!isPropertyDeclaration(member)) {
      continue;
    }

    // Look for decorators in modifiers (TypeScript stores them there)
    const memberModifiers = member.modifiers;
    if (!memberModifiers?.length) {
      continue;
    }

    let required = false;
    let model = false;
    const propDecorator = Array.from(memberModifiers).find((member): member is PropertyDecorator => {
      const result = isPropertyDecorator(member, sourceFile);
      required = !!result.required;
      model = !!result.model;
      return result.decorator
    });

    if (propDecorator) {
      const nameNode = getNameOfDeclaration(member);
      if (nameNode && isIdentifier(nameNode)) {
        const propName = nameNode.text;
        // An accessor declared again overrides the inherited one, whatever their aliases
        const overridden = Array.from(properties).find(([, property]) => property.name === propName);
        if (overridden) {
          properties.delete(overridden[0]);
          // The event of change of an overridden model goes with it
          const change = toModelChangeEvent(overridden[0]);
          // One of a compiled library tells no declaration: its event of change can't be told from an event of the same name
          if (overridden[1].declaration && events.get(change)?.declaration === overridden[1].declaration) {
            events.delete(change);
          }
        }

        const metadata = extractPropertyMetadata(member, nameNode, propName, propDecorator, required, accessorOwner, sourceFile);
        const actualPropName = metadata.alias ?? propName;
        const conflictingProperty = properties.get(actualPropName);
        if (!conflictingProperty) {
          properties.set(actualPropName, metadata);
          if (model) {
            events.set(toModelChangeEvent(actualPropName), { type: metadata.type, declaration: metadata.declaration });
          }
        } else if (bindings.onConflict) {
          bindings.onConflict(actualPropName, conflictingProperty, metadata, declaration);
        } else {
          // An input of a compiled library has no source: the error points at the property of the class
          const { span: { start, end }, sourceFile: conflictingSourceFile } = conflictingProperty instanceof ComponentPropertyMetadataWithSpan ? conflictingProperty : metadata;
          const { line, character } = conflictingSourceFile.getLineAndCharacterOfPosition(start);
          const { fileName, text } = conflictingSourceFile;
          throw new Error(`Failed to extract metadata from an imported ${kind} in the template - ${fileName}\n[Ln ${line + 1}, Col ${character + 1}] - A property identified by name ${actualPropName} was already defined\n ---> ${slice(text, start - character, end)}`);
        }
      }

      continue;
    }

    const eventDecorator = Array.from(memberModifiers).find(member => isEventDecorator(member, sourceFile));
    if (eventDecorator) {
      const nameNode = getNameOfDeclaration(member);
      if (nameNode && isIdentifier(nameNode)) {
        const eventName = nameNode.text;
        events.set(eventName, extractEventMetadata(member, eventName, accessorOwner, toMemberDeclaration(nameNode, sourceFile)));
      }

      continue;
    }

    if (!collectContentTemplate(member, memberModifiers, accessorOwner, sourceFile, contentTemplates)) {
      bindings.unknownContentTemplates = true;
    }
  }
}

/**
 * The kind of content template each decorator of `@Query` reading one declares.
 */
const CONTENT_TEMPLATE_QUERIES: Readonly<Record<string, ComponentContentTemplateMetadata['kind']>> = {
  contentTemplate: 'optional',
  contentTemplateRequired: 'required',
  contentTemplateAll: 'all'
};

/**
 * Collects the content template an accessor reads, when one of its decorators is `@Query.contentTemplate`,
 * `@Query.contentTemplateRequired` or `@Query.contentTemplateAll` naming it with a string: the template the element of
 * the component is given among its children under that name, a template literal or parentheses too. A query naming its
 * template otherwise (a constant) is left out, and the caller told: a template given under a name the component does
 * not know is then not rejected. The arguments of a template read by an accessor with a private or computed name are
 * not checked (`unknown[]`): its type can't be referenced.
 *
 * @param member - The accessor.
 * @param modifiers - Its modifiers, its decorators among them.
 * @param accessorOwner - The type of the class the metadata are extracted for (see {@link getAccessorOwnerType}).
 * @param sourceFile - The source file declaring the accessor.
 * @param contentTemplates - The content templates collected so far, filled in place: a template read again by a
 *   subclass overrides the inherited one.
 * @returns `false` when the accessor reads a content template under a name the compiler can't read, `true` otherwise.
 */
function collectContentTemplate(member: PropertyDeclaration, modifiers: NonNullable<PropertyDeclaration['modifiers']>, accessorOwner: string, sourceFile: SourceFile, contentTemplates: Map<string, ComponentContentTemplateMetadata>): boolean {
  for (let i = 0; i < modifiers.length; i++) {
    const modifier = modifiers[i];
    const call = isDecorator(modifier) && isCallExpression(modifier.expression) ? modifier.expression : undefined;
    // Imported under another name or through a namespace too
    const [decorator, query, ...rest] = (call && readDecoratorPath(call.expression, sourceFile)) ?? [];
    if (decorator !== 'Query' || query === undefined || rest.length || !Object.hasOwn(CONTENT_TEMPLATE_QUERIES, query)) {
      continue;
    }

    const [argument] = call!.arguments;
    const name = getStringOption(argument && unwrapOption(argument));
    if (!name) {
      return false;
    }

    const kind = CONTENT_TEMPLATE_QUERIES[query];
    const nameNode = getNameOfDeclaration(member);
    contentTemplates.set(name.text, nameNode && isIdentifier(nameNode)
      ? { type: extractContentTemplateType(member, nameNode.text, accessorOwner, kind), kind, declaration: toMemberDeclaration(nameNode, sourceFile) }
      : { type: 'unknown[]', kind });
    return true;
  }

  return true;
}

/**
 * Builds the type of the arguments a component renders a content template with, referenced through the accessor of
 * the query, as the types of the inputs are (see {@link extractBindingType}): the `Params` of the `TemplateRef` it
 * holds, or of the `ContentTemplate`s for `@Query.contentTemplateAll`.
 *
 * @example
 * // @Query.contentTemplate<[user: User]>('row') accessor row!: QuerySignal<TemplateRef<[user: User]> | null>;
 * (ReturnType<import('/src/x.xd.component').XComponent['row']> extends import('@xaendar/core').TemplateRef<infer Params> | null ? Params : never)
 *
 * @param member - The accessor.
 * @param name - The name of the accessor.
 * @param accessorOwner - The type of the class the metadata are extracted for (see {@link getAccessorOwnerType}).
 * @param kind - The kind of the query.
 * @returns The type, `unknown[]` when the accessor declares no type.
 */
function extractContentTemplateType(member: PropertyDeclaration, name: string, accessorOwner: string, kind: ComponentContentTemplateMetadata['kind']): string {
  if (!member.type) {
    return 'unknown[]';
  }

  const value = `ReturnType<${accessorOwner}['${name}']>`;
  return kind === 'all'
    ? `(${value} extends readonly import('@xaendar/core').ContentTemplate<infer Params>[] ? Params : never)`
    : `(${value} extends import('@xaendar/core').TemplateRef<infer Params> | null ? Params : never)`;
}

/**
 * Finds the named class declarations of a source file decorated with the given class decorator.
 *
 * @param sourceFile - TypeScript source file that contains the class declarations to inspect.
 * @param decoratorName - Name of the class decorator to look for (e.g. `WebComponent`).
 * @returns The matching class declarations, each with its decorator.
 */
function getDecoratedClassDeclarations<D extends ClassDecoratorNode>(sourceFile: SourceFile, decoratorName: D['expression']['expression']['text']): { klass: ClassDeclarationWithName, decorator: D }[] {
  const found = new Array<{ klass: ClassDeclarationWithName, decorator: D }>();
  const statements = sourceFile.statements;

  for (let i = 0; i < statements.length; i++) {
    const node = statements[i];
    if (classDeclarationHasName(node)) {
      const decorator = findClassDecorator<D>(node, decoratorName, sourceFile);
      if (decorator) {
        found.push({ klass: node, decorator });
      }
    }
  }

  return found;
}

/**
 * Tells whether a node is a class declaration with a name.
 *
 * @param node - The node to inspect.
 * @returns `true` if the node declares a named class, `false` otherwise.
 */
function classDeclarationHasName(node: Node): node is ClassDeclarationWithName {
  return isClassDeclaration(node) && !!node.name?.text;
}

/**
 * Extracts the properties and the events of a directive a component declares among its host directives: from its
 * decorators, or, for a directive of a compiled library, whose declarations keep no decorator, from the manifest of its
 * package.
 *
 * @param directive - The class of the directive, with the file declaring it.
 * @param compilerOptions - Project compiler options, driving how the modules declaring its base classes are resolved.
 * @returns The properties and the events, `undefined` when the class has no name.
 * @throws If two properties of the directive resolve to the same name, or the manifest of its library can't be read.
 */
function extractHostDirectiveBindings({ declaration, sourceFile }: ResolvedClass, compilerOptions: CompilerOptions | undefined): Pick<ComponentMetadata, 'properties' | 'events'> | undefined {
  if (!classDeclarationHasName(declaration)) {
    return undefined;
  }

  return readLibraryClass(sourceFile.fileName, declaration.name.text) ?? extractBindingsMetadata(declaration, sourceFile, 'directive', compilerOptions);
}

/**
 * Finds the call decorator with the given name applied to a class declaration.
 *
 * Supports both direct usage (`@WebComponent(...)`) and namespaced usage (`@xaendar.WebComponent(...)`), and a decorator
 * of `@xaendar/core` imported under another name.
 *
 * @param classDecl - Class declaration whose decorators should be inspected.
 * @param decoratorName - Name of the decorator to look for.
 * @param sourceFile - The file of the class, whose imports give the names of the decorators.
 * @returns The matching decorator node, or `undefined` when the class is not decorated with it.
 */
function findClassDecorator<D extends ClassDecoratorNode>(classDecl: ClassLikeDeclaration, decoratorName: D['expression']['expression']['text'], sourceFile: SourceFile): D | undefined {
  const decorators = getDecorators(classDecl);
  if (!decorators?.length) {
    return undefined;
  }

  let i = 0;
  let found: D | undefined;

  while (i < decorators.length && !found) {
    const decorator = decorators[i];
    if (!isCallExpression(decorator.expression)) {
      i++;
      continue;
    }

    // Imported under another name (`WebComponent as Component`) or through a namespace (`@xd.WebComponent(...)`) too
    const path = readDecoratorPath(decorator.expression.expression, sourceFile);
    const isSearchedDecorator = (_decorator: Decorator): _decorator is D => path?.at(-1) === decoratorName;

    if (isSearchedDecorator(decorator)) {
      found = decorator;
    }

    i++;
  }

  return found;
}

/**
 * Extracts the selector, template and style urls from @WebComponent or @Directive decorator arguments.
 * Directives only declare a selector.
 *
 * @example
 * \@WebComponent({ selector: 'my-button', templateUrl: './my-button.xd.component.html' })
 *
 * @param decorator - The decorator node to read the arguments from.
 * @returns The literal values declared by the decorator, empty when missing or not literal.
 */
function extractMetadaFromDecorator(decorator: ClassDecoratorNode): Pick<ComponentMetadata, 'selector' | 'templateUrl' | 'styleUrls' | 'clientOnly' | 'extends'> {
  const retVal: ReturnType<typeof extractMetadaFromDecorator> = {
    selector: '',
    templateUrl: '',
    styleUrls: undefined,
  };

  try {
    const args = decorator.expression.arguments;
    if (args.length === 0) {
      return retVal;
    }

    // Expect an object literal: { selector: '...' }
    const arg = unwrapOption(args[0]);
    if (!isObjectLiteralExpression(arg)) {
      return retVal;
    }

    for (let i = 0; i < arg.properties.length; i++) {
      const prop = arg.properties[i];
      if (isPropertyAssignment(prop)) {
        const value = unwrapOption(prop.initializer);
        switch (getOptionName(prop)) {
          case 'selector':
            retVal.selector = getStringOption(value)?.text ?? '';
            break;
          case 'templateUrl':
            retVal.templateUrl = getStringOption(value)?.text ?? '';
            break;
          case 'styleUrl':
            retVal.styleUrls = readStyleUrls(value);
            break;
          case 'extends':
            retVal.extends = getStringOption(value)?.text;
            break;
          case 'ssr':
            retVal.clientOnly = extractClientOnly(value);
            break;
        }
      }
    }

    return retVal;
  } catch {
    return retVal;
  }
}

/**
 * Tells whether a `@WebComponent` declares a trigger the browser waits for before hydrating the component, or rendering
 * the one the server leaves to it: an `ssr.hydrate` that is neither `load`, which the server does not write, nor `never`,
 * which nothing fires. One that is no string literal may be any of them.
 *
 * @param decorator - The `@WebComponent` decorator to read.
 * @returns `true` when it does.
 */
export function declaresHydrateTrigger(decorator: WebComponentDecorator): boolean {
  const ssr = getSsrOption(decorator);
  const hydrate = ssr && isObjectLiteralExpression(ssr) ? getOptionValue(findOption(ssr, 'hydrate')) : undefined;
  if (!hydrate) {
    return false;
  }

  const trigger = getStringOption(hydrate)?.text;
  return trigger !== 'load' && trigger !== 'never';
}

/**
 * Tells whether the server renders the component a `@WebComponent` declares, in a project rendering on the server.
 *
 * @param decorator - The `@WebComponent` decorator to read.
 * @returns `false` when it declares `ssr: { render: false }`.
 */
export function rendersOnServer(decorator: WebComponentDecorator): boolean {
  const ssr = getSsrOption(decorator);
  return !ssr || !extractClientOnly(ssr);
}

/**
 * Returns the value of the `ssr` option of a `@WebComponent`.
 *
 * @param decorator - The `@WebComponent` decorator to read.
 * @returns The value, `undefined` when the decorator does not declare it.
 */
function getSsrOption(decorator: WebComponentDecorator): Node | undefined {
  const argument = decorator.expression.arguments[0];
  const options = argument && unwrapOption(argument);
  return options && isObjectLiteralExpression(options) ? getOptionValue(findOption(options, 'ssr')) : undefined;
}

/**
 * Reads whether the `ssr` option of a `@WebComponent` renders the component only in the browser.
 *
 * @param ssr - The value of the option.
 * @returns The trigger next to `render: false`, if any, `undefined` when the server renders the component.
 */
function extractClientOnly(ssr: Node): ComponentMetadata['clientOnly'] {
  if (!isObjectLiteralExpression(ssr)) {
    return undefined;
  }

  let render = false;
  let hydrate: string | undefined;
  for (let i = 0; i < ssr.properties.length; i++) {
    const option = ssr.properties[i];
    if (isPropertyAssignment(option)) {
      const value = unwrapOption(option.initializer);
      switch (getOptionName(option)) {
        case 'render':
          render = value.kind === SyntaxKind.FalseKeyword;
          break;
        case 'hydrate':
          hydrate = getStringOption(value)?.text;
          break;
      }
    }
  }

  if (!render) {
    return undefined;
  }

  return hydrate ? { hydrate } : {};
}

/**
 * Checks if a modifier is a decorator declaring an input: `@Property`, `@Property.required`, `@Model` or `@Model.required`,
 * also imported under another name or through a namespace of `@xaendar/core`.
 *
 * @param modifier - The modifier of the accessor.
 * @param sourceFile - The file of the accessor.
 * @returns Whether the modifier is one of them, whether it declares a required input and whether it declares a model.
 */
function isPropertyDecorator(modifier: ModifierLike, sourceFile: SourceFile): { decorator: boolean, required?: true, model?: true } {
  if (!isDecorator(modifier)) {
    return {
      decorator: false
    }
  }

  const expr = modifier.expression;
  if (!isCallExpression(expr)) {
    return {
      decorator: false
    }
  }

  // Imported under another name or through a namespace too
  const [name, variant, ...rest] = readDecoratorPath(expr.expression, sourceFile) ?? [];

  // @Property(... or @Model(..., @Property.required(... or @Model.required(...
  if (name && isInputDecoratorName(name) && (variant === undefined || (variant === 'required' && !rest.length))) {
    return toInputDecorator(name, variant !== undefined);
  }

  return {
    decorator: false
  }
}

/**
 * Tells whether a name is the one of a decorator declaring an input.
 *
 * @param name - The name the decorator is called with.
 * @returns `true` for `Property` and `Model`.
 */
function isInputDecoratorName(name: string): name is PropertyDecorator['expression']['expression']['text'] {
  return name === 'Property' || name === 'Model';
}

/**
 * Describes a decorator declaring an input (see {@link isPropertyDecorator}).
 *
 * @param name - The name of the decorator.
 * @param required - Whether it is the `required` variant.
 * @returns The description.
 */
function toInputDecorator(name: PropertyDecorator['expression']['expression']['text'], required: boolean): { decorator: true, required?: true, model?: true } {
  const result: { decorator: true, required?: true, model?: true } = { decorator: true };
  if (required) {
    result.required = true;
  }

  if (name === 'Model') {
    result.model = true;
  }

  return result;
}

/**
 * Finds the alias the options of a decorator declaring an input give the input, written as a string literal.
 *
 * @param decorator - The `@Property` or `@Model` decorator.
 * @param required - Whether the decorator is `@Property.required` or `@Model.required`, whose options are its first
 *   argument instead of the second.
 * @returns The literal of the alias, `undefined` when the input declares none.
 */
function findAliasLiteral(decorator: PropertyDecorator, required: boolean): StringLiteralLike | undefined {
  const options = findInputOptions(decorator, required);
  return options && getStringOption(getOptionValue(findOption(options, 'alias')));
}

/**
 * Finds the options of a decorator declaring an input (see {@link unwrapOption}).
 *
 * @param decorator - The `@Property` or `@Model` decorator.
 * @param required - Whether the decorator is `@Property.required` or `@Model.required`, whose options are its first
 *   argument instead of the second.
 * @returns The object literal of the options, `undefined` when the decorator has none, or not as an object literal.
 */
function findInputOptions(decorator: PropertyDecorator, required: boolean): ObjectLiteralExpression | undefined {
  const args = decorator.expression.arguments;
  const options = required ? args[0] : args[1];
  const value = options && unwrapOption(options);
  return value && isObjectLiteralExpression(value) ? value : undefined;
}

/**
 * Reports the options of the inputs of a component the compiler cannot read, which it would leave out: options that are
 * not an object literal, a spread or a computed name among them, an `alias` that is not a string literal.
 *
 * @param errors - The errors, filled.
 * @param sourceFile - The source file declaring the component.
 * @param klass - The class of the component.
 */
function reportInputOptions(errors: WebComponentError[], sourceFile: SourceFile, klass: ClassDeclarationWithName): void {
  for (let i = 0; i < klass.members.length; i++) {
    const member = klass.members[i];
    if (!isPropertyDeclaration(member) || !isIdentifier(member.name)) {
      continue;
    }

    let found: { decorator: boolean, required?: true, model?: true } = { decorator: false };
    const decorator = member.modifiers?.find((modifier): modifier is PropertyDecorator => (found = isPropertyDecorator(modifier, sourceFile)).decorator);
    reportStackedDecorators(errors, sourceFile, `${klass.name.text}.${member.name.text}`, member, decorator);
    const args = decorator?.expression.arguments;
    const options = args && (found.required ? args[0] : args[1]);
    if (!options) {
      continue;
    }

    const described = `@${found.model ? 'Model' : 'Property'} of ${klass.name.text}.${member.name.text}`;
    const value = unwrapOption(options);
    if (!isObjectLiteralExpression(value)) {
      reportAt(errors, sourceFile, `The options of ${described} must be an object literal: the compiler reads them from the source`, options);
      continue;
    }

    const unnamed = findUnnamedOption(value);
    if (unnamed) {
      reportAt(errors, sourceFile, `The options of ${described} must be written one by one: the compiler reads them from the source, never through a spread or a computed name`, unnamed);
    }

    const alias = findOption(value, 'alias');
    if (alias && !getStringOption(getOptionValue(alias))) {
      reportAt(errors, sourceFile, `The alias option of ${described} must be a string literal`, alias);
    }

    for (const [option, replacement] of REMOVED_INPUT_OPTIONS) {
      const removed = findOption(value, option);
      if (removed) {
        reportAt(errors, sourceFile, `${described} declares the ${option} option, which is now a decorator: write @${replacement}() above it, giving it the name of the attribute${option === 'attribute' ? ' or the function converting its text' : ''}`, removed);
      }
    }
  }
}

/**
 * The options `@Property` and `@Model` no longer take, with the decorators replacing them.
 */
const REMOVED_INPUT_OPTIONS = [['reflect', 'Reflected'], ['attribute', 'Attribute']] as const;

/**
 * Reports the `@Attribute` or `@Reflected` of an accessor that decorates no input: written without a `@Property` or a
 * `@Model`, or below it, so applied before it, which the runtime rejects.
 *
 * @param errors - The errors, filled.
 * @param sourceFile - The source file declaring the component.
 * @param described - The class and the name of the accessor, as the errors name it (`MyEl.size`).
 * @param member - The accessor.
 * @param input - The `@Property` or `@Model` of the accessor, if any.
 */
function reportStackedDecorators(errors: WebComponentError[], sourceFile: SourceFile, described: string, member: PropertyDeclaration, input: PropertyDecorator | undefined): void {
  const inputIndex = input ? member.modifiers!.indexOf(input) : -1;
  for (const name of ['Attribute', 'Reflected'] as const) {
    const stacked = findStackedDecorator(member, name, sourceFile);
    if (stacked && stacked.index > inputIndex) {
      reportAt(errors, sourceFile, `@${name} of ${described} decorates no input: write it above the @Property or @Model of the accessor`, stacked.call);
    }
  }
}

/**
 * Reports two inputs of a component, its own or inherited, that a template binds by the same name (`a` aliased `size`
 * and `size`): a binding could set either. The second one is reported where it is declared, on the name of the class
 * when an ancestor declares it.
 *
 * @param errors - The errors, filled.
 * @param sourceFile - The source file declaring the component.
 * @param klass - The class of the component.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 */
function reportInputConflicts(errors: WebComponentError[], sourceFile: SourceFile, klass: ClassDeclarationWithName, compilerOptions: CompilerOptions): void {
  extractBindingsMetadata(klass, sourceFile, 'component', compilerOptions, (name, first, second, declaration) => {
    const message = `${klass.name.text} has two inputs a template binds as ${name}, ${first.name} and ${second.name}: give one of them another alias`;
    declaration === klass ? errors.push({ message, span: second.span }) : reportAt(errors, sourceFile, message, klass.name);
  });
}

/**
 * Leaves two inputs named alike to the check reporting them (see {@link reportInputConflicts}), the first one kept.
 */
function ignoreConflict(): void {
  // Reported by findWebComponentErrors
}

/**
 * Finds a decorator of an accessor stacked on its `@Property` or `@Model`, `@Attribute` or `@Reflected`, called by the
 * name `@xaendar/core` exports it with, imported under another name or through a namespace too.
 *
 * @param property - The accessor.
 * @param name - The name of the decorator.
 * @param sourceFile - The source file declaring the accessor.
 * @returns The position of the decorator among the modifiers of the accessor and its call, `undefined` when the accessor
 *   has none.
 */
function findStackedDecorator(property: PropertyDeclaration, name: 'Attribute' | 'Reflected', sourceFile: SourceFile): { index: number, call: CallExpression } | undefined {
  const modifiers = property.modifiers ?? [];
  for (let i = 0; i < modifiers.length; i++) {
    const modifier = modifiers[i];
    if (isDecorator(modifier) && isCallExpression(modifier.expression)) {
      const path = readDecoratorPath(modifier.expression.expression, sourceFile);
      if (path?.length === 1 && path[0] === name) {
        return { index: i, call: modifier.expression };
      }
    }
  }

  return undefined;
}

/**
 * Finds the name of the attribute writing an input, declared by `@Attribute` as the runtime reads it: a string literal
 * names it, in lowercase as an HTML document writes it, any other argument (none, a function converting the text) names
 * it after the alias of the input or the name of its property, in kebab-case.
 *
 * @param decorator - The call of `@Attribute`.
 * @param name - The name of the property of the input.
 * @param alias - Its alias, if any.
 * @returns The name of the attribute.
 */
function findAttributeName(decorator: CallExpression, name: string, alias: string | undefined): string {
  const argument = decorator.arguments[0];
  return getStringOption(argument && unwrapOption(argument))?.text.replace(/[A-Z]/g, letter => letter.toLowerCase()) ?? toKebabCase(alias ?? name);
}

/**
 * Extracts property metadata from a @Property, @Property.required, @Model or @Model.required decorator.
 *
 * @param property - The accessor decorated with `@Property` or `@Model`.
 * @param nameNode - The name of the accessor.
 * @param name - The text of the name of the accessor.
 * @param decorator - The `@Property` or `@Model` decorator of the accessor.
 * @param required - Whether the decorator is `@Property.required` or `@Model.required`.
 * @param accessorOwner - The type of the class the metadata are extracted for, which declares or inherits the accessor, as referenced from any file (see {@link getAccessorOwnerType}).
 * @param sourceFile - The source file declaring the accessor.
 * @returns The metadata of the property, with the span of its name or of its alias.
 */
function extractPropertyMetadata(property: PropertyDeclaration, nameNode: Identifier, name: string, decorator: PropertyDecorator, required: boolean, accessorOwner: string, sourceFile: SourceFile): ComponentPropertyMetadataWithSpan {
  // Property decorators are always call expressions (`@Property(...)`, `@Property.required(...)`)
  const args = decorator.expression.arguments;
  /*
    In case of duplicate @Property names (alias and propName or alias and alias)
    We need to store the span where the propName is present, if an alias is declared
    these values will be overwritten
  */
  const metadata = new ComponentPropertyMetadataWithSpan({ start: nameNode.getStart(), end: nameNode.getEnd() }, sourceFile, name, extractBindingType(property, name, accessorOwner, false));
  metadata.required = required;
  metadata.declaration = toMemberDeclaration(nameNode, sourceFile);

  if (args.length) {
    const options = findInputOptions(decorator, required);
    const incomingType = options ? findTransformIncomingType(property, name, accessorOwner, options, sourceFile) : undefined;
    if (incomingType) {
      metadata.type = incomingType;
    }

    const initializer = findAliasLiteral(decorator, required);
    if (initializer) {
      metadata.alias = initializer.text;
      metadata.span = {
        start: initializer.getStart(),
        end: initializer.getEnd()
      };
    }

  }

  const attribute = findStackedDecorator(property, 'Attribute', sourceFile);
  if (attribute) {
    metadata.attribute = findAttributeName(attribute.call, name, metadata.alias);
  }

  return metadata
}

/**
 * Finds the type a property with a `transform` accepts from outside: the one the template must bind.
 *
 * It is, in order, the second type argument of the input signal of the accessor (`InputSignal<number, string>`, also
 * wrapped by `Aliased`), which `@Property` requires when the `transform` takes another type, the annotation of the
 * parameter of the `transform`, or nothing, so that the type of the value of the signal is used. The type argument is
 * read through the accessor, as the type of the value is (see {@link extractBindingType}), so that its names, local to
 * the file or parameters of the class, resolve in the file declaring it; the annotation is copied, its names written as
 * `import()` types (see {@link qualifyType}), unless one of them cannot be referenced from another file (a declaration
 * of the file it does not export, a type parameter): the incoming type is then read through the accessor too.
 *
 * @param property - The accessor decorated with `@Property`.
 * @param name - The name of the accessor.
 * @param accessorOwner - The type of the class the metadata are extracted for, as referenced from any file.
 * @param options - The options object literal of the decorator.
 * @param sourceFile - The source file declaring the accessor.
 * @returns The type of the incoming value, `undefined` if the property has no `transform` or no type is declared for it.
 */
function findTransformIncomingType(property: PropertyDeclaration, name: string, accessorOwner: string, options: ObjectLiteralExpression, sourceFile: SourceFile): string | undefined {
  const transform = findOption(options, 'transform');
  if (!transform) {
    return undefined;
  }

  const incoming = `(${accessorOwner}['${name}'] extends import('@xaendar/core').InputSignal<any, infer Incoming> ? Incoming : never)`;
  if (declaresIncomingType(property.type)) {
    return incoming;
  }

  const callback = getOptionValue(transform);
  const signature = callback && (isArrowFunction(callback) || isFunctionExpression(callback) || isMethodDeclaration(callback)) ? callback : undefined;
  const parameterType = signature?.parameters[0]?.type;
  if (!signature || !parameterType) {
    return undefined;
  }

  const typeParameters = collectTypeParameterNames(signature.typeParameters);
  addLocalTypeNames(property, typeParameters);
  return qualifyType(parameterType, sourceFile, typeParameters) ?? incoming;
}

/**
 * Adds the types only the code around an accessor names, which another file cannot reference: the type parameters of its
 * class and, for the class of a mixin, the ones of the function returning it and the types its body declares.
 *
 * @param property - The accessor.
 * @param names - The names of the types, filled.
 */
function addLocalTypeNames(property: PropertyDeclaration, names: Set<string>): void {
  for (let node: Node = property.parent; !isSourceFile(node); node = node.parent) {
    if (isClassLike(node) || isFunctionLike(node)) {
      node.typeParameters?.forEach(({ name }) => names.add(name.text));
    } else if (isBlock(node)) {
      for (let i = 0; i < node.statements.length; i++) {
        const statement = node.statements[i];
        if ((isInterfaceDeclaration(statement) || isTypeAliasDeclaration(statement) || isClassDeclaration(statement) || isEnumDeclaration(statement)) && statement.name) {
          names.add(statement.name.text);
        }
      }
    }
  }
}

/**
 * Lists the names of type parameters, which a type copied into another file cannot reference.
 *
 * @param lists - The type parameters of a class, of a function.
 * @returns The names.
 */
function collectTypeParameterNames(...lists: (NodeArray<TypeParameterDeclaration> | undefined)[]): Set<string> {
  return new Set(lists.flatMap(list => list ? list.map(({ name }) => name.text) : []));
}

/**
 * Tells whether the type of an accessor declares the type its input accepts from outside: a second type argument of its
 * input signal, `Aliased` unwrapped (`Aliased<InputSignal<number, string>, 'size'>`), whose own second type argument is
 * the alias.
 *
 * @param type - The type of the accessor.
 * @returns `true` when it declares one.
 */
function declaresIncomingType(type: TypeNode | undefined): boolean {
  if (!type || !isTypeReferenceNode(type)) {
    return false;
  }

  const typeName = isIdentifier(type.typeName) ? type.typeName.text : type.typeName.right.text;
  const signal = typeName === 'Aliased' ? type.typeArguments?.[0] : type;
  return !!signal && isTypeReferenceNode(signal) && !!signal.typeArguments?.[1];
}

/**
 * Writes a type as a template can reference it from another file: the names it uses, imported or exported by the file of
 * the property, become `import()` types of the module declaring them (`typeof` of a value too), and the relative module
 * of an `import()` type an absolute one.
 *
 * @example
 * // import { Tag } from './tag.type'; transform: (tags: Tag[]) => ...
 * Tag[] -> import('/src/tag.type').Tag[]
 *
 * @param type - The type node, in `sourceFile`.
 * @param sourceFile - The source file declaring the property.
 * @param typeParameters - The names of the type parameters in scope, of the class and of the function.
 * @returns The text of the type, names found neither in the imports nor in the declarations of the file (globals) left
 *   as written; `undefined` when it uses a name another file cannot reference: a type parameter, a declaration the file
 *   does not export.
 */
function qualifyType(type: TypeNode, sourceFile: SourceFile, typeParameters: ReadonlySet<string>): string | undefined {
  const start = type.getStart(sourceFile);
  const replacements = new Array<{ start: number, end: number, text: string }>();
  if (!collectTypeReplacements(type, sourceFile, start, typeParameters, replacements)) {
    return undefined;
  }

  let text = type.getText(sourceFile);
  for (let i = replacements.length - 1; i >= 0; i--) {
    const { start: from, end, text: replacement } = replacements[i];
    text = `${text.slice(0, from)}${replacement}${text.slice(end)}`;
  }

  return text;
}

/**
 * Collects the replacements of the names a node of a type, and the nodes it holds, use by the `import()` types of the
 * modules declaring them (see `qualifyType`).
 *
 * @param node - The node.
 * @param sourceFile - The source file declaring the property.
 * @param start - Where the type starts in the source file.
 * @param typeParameters - The names of the type parameters in scope.
 * @param replacements - The replacements, filled with their ranges in the text of the type.
 * @returns `false` when the node uses a name another file cannot reference.
 */
function collectTypeReplacements(node: Node, sourceFile: SourceFile, start: number, typeParameters: ReadonlySet<string>, replacements: Array<{ start: number, end: number, text: string }>): boolean {
  // import('./tag.type').Tag: the module is found from the file of the type
  const literal = isImportTypeNode(node) && isLiteralTypeNode(node.argument) ? node.argument.literal : undefined;
  if (literal && isStringLiteral(literal) && literal.text.startsWith('.')) {
    replacements.push({ start: literal.getStart(sourceFile) - start, end: literal.getEnd() - start, text: toStringLiteral(resolveModuleSpecifier(literal.text, sourceFile.fileName)) });
  }

  // Tag, ns.Tag, typeof DEFAULTS
  const entityName = isTypeReferenceNode(node) ? node.typeName : isTypeQueryNode(node) ? node.exprName : undefined;
  if (entityName) {
    let name: EntityName = entityName;
    while (isQualifiedName(name)) {
      name = name.left;
    }

    const qualifier = typeParameters.has(name.text) ? null : findTypeQualifier(name.text, sourceFile);
    if (qualifier === null) {
      return false;
    }

    if (qualifier) {
      // A reference through a namespace import (`ns.Tag`) only needs the namespace replaced
      const isNamespace = name !== entityName;
      replacements.push({ start: name.getStart(sourceFile) - start, end: name.getEnd() - start, text: isNamespace && qualifier.namespace ? `import(${toStringLiteral(qualifier.module)})` : `import(${toStringLiteral(qualifier.module)}).${qualifier.name}` });
    }
  }

  return !forEachChild(node, child => collectTypeReplacements(child, sourceFile, start, typeParameters, replacements) ? undefined : true);
}

/**
 * Finds the module declaring a name a type uses in a file: the one it is imported from, or the file itself when it
 * exports it.
 *
 * @param name - The name used by the type.
 * @param sourceFile - The file using the name.
 * @returns The module, the name it exports and whether the name is a namespace import; `null` when the file declares the
 *   name without exporting it, `undefined` when it does not declare it.
 */
function findTypeQualifier(name: string, sourceFile: SourceFile): { module: string, name: string, namespace: boolean } | null | undefined {
  const statements = sourceFile.statements;
  for (let i = 0; i < statements.length; i++) {
    const statement = statements[i];
    if (isImportDeclaration(statement) && isStringLiteral(statement.moduleSpecifier)) {
      const module = resolveModuleSpecifier(statement.moduleSpecifier.text, sourceFile.fileName);
      const clause = statement.importClause;
      if (clause?.name?.text === name) {
        return { module, name: 'default', namespace: false };
      }

      const bindings = clause?.namedBindings;
      if (bindings && isNamespaceImport(bindings) && bindings.name.text === name) {
        return { module, name, namespace: true };
      }

      if (bindings && isNamedImports(bindings)) {
        const element = bindings.elements.find(({ name: localName }) => localName.text === name);
        if (element) {
          return { module, name: (element.propertyName ?? element.name).text, namespace: false };
        }
      }
    } else if (declaresName(statement, name)) {
      const exported = findExportedName(statement, name, sourceFile);
      return exported === undefined ? null : { module: sourceFile.fileName.replaceAll('\\', '/').replace(/\.ts$/, ''), name: exported, namespace: false };
    }
  }

  return undefined;
}

/**
 * Tells whether a statement declares a name a type can use: a type, a class, an enum, a function or a variable.
 *
 * @param statement - The statement.
 * @param name - The name.
 * @returns `true` when it declares it.
 */
function declaresName(statement: Statement, name: string): statement is InterfaceDeclaration | TypeAliasDeclaration | ClassDeclaration | EnumDeclaration | FunctionDeclaration | VariableStatement {
  if (isVariableStatement(statement)) {
    return statement.declarationList.declarations.some(declaration => isIdentifier(declaration.name) && declaration.name.text === name);
  }

  return (isInterfaceDeclaration(statement) || isTypeAliasDeclaration(statement) || isClassDeclaration(statement) || isEnumDeclaration(statement) || isFunctionDeclaration(statement)) && statement.name?.text === name;
}

/**
 * Finds the name a file exports one of its declarations with: its own (`export interface Tag`), `default`
 * (`export default class Tag`, `export default Tag`), or the one an `export { Tag as Label }` of the file gives it.
 *
 * @param statement - The statement declaring the name.
 * @param name - The name.
 * @param sourceFile - The file.
 * @returns The exported name, `undefined` when the file does not export the declaration.
 */
function findExportedName(statement: InterfaceDeclaration | TypeAliasDeclaration | ClassDeclaration | EnumDeclaration | FunctionDeclaration | VariableStatement, name: string, sourceFile: SourceFile): string | undefined {
  const modifiers = statement.modifiers;
  if (modifiers?.some(modifier => modifier.kind === SyntaxKind.ExportKeyword)) {
    return modifiers?.some(modifier => modifier.kind === SyntaxKind.DefaultKeyword) ? 'default' : name;
  }

  const statements = sourceFile.statements;
  for (let i = 0; i < statements.length; i++) {
    const exported = statements[i];
    if (isExportAssignment(exported) && !exported.isExportEquals && isIdentifier(exported.expression) && exported.expression.text === name) {
      return 'default';
    }

    if (isExportDeclaration(exported) && !exported.moduleSpecifier && exported.exportClause && isNamedExports(exported.exportClause)) {
      const element = exported.exportClause.elements.find(({ name: exportedName, propertyName }) => (propertyName ?? exportedName).text === name);
      if (element) {
        return element.name.text;
      }
    }
  }

  return undefined;
}

/**
 * Resolves the specifier of an import, as written in a file, to the path to reference the module from any other file.
 *
 * @param specifier - The module specifier: a relative path, a package or an alias, the latter two left untouched.
 * @param fileName - The file containing the import.
 * @returns The absolute path of the module, without extension, for a relative specifier.
 */
function resolveModuleSpecifier(specifier: string, fileName: string): string {
  if (!specifier.startsWith('.')) {
    return specifier;
  }

  const segments = fileName.replaceAll('\\', '/').split('/');
  segments.pop();
  const parts = specifier.split('/');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part === '..') {
      segments.pop();
    } else if (part !== '.') {
      segments.push(part);
    }
  }

  return segments.join('/').replace(/\.ts$/, '');
}

/**
 * Checks if a modifier is an @Event decorator, also imported under another name or through a namespace of
 * `@xaendar/core`.
 *
 * @param modifier - The modifier of the accessor.
 * @param sourceFile - The file of the accessor.
 * @returns `true` for an @Event decorator.
 */
function isEventDecorator(modifier: ModifierLike, sourceFile: SourceFile): modifier is EventDecorator {
  if (modifier.kind !== SyntaxKind.Decorator) {
    return false;
  }

  const expr = isCallExpression(modifier.expression) ? modifier.expression.expression : modifier.expression;
  const path = readDecoratorPath(expr, sourceFile);
  return path?.length === 1 && path[0] === 'Event';
}

/**
 * Extracts event metadata from @Event decorator.
 *
 * @param event - The accessor decorated with `@Event`.
 * @param name - The name of the accessor.
 * @param accessorOwner - The type of the class the metadata are extracted for, which declares or inherits the accessor, as referenced from any file (see {@link getAccessorOwnerType}).
 * @param declaration - Where the accessor is declared.
 * @returns The metadata of the event.
 */
function extractEventMetadata(event: PropertyDeclaration, name: string, accessorOwner: string, declaration: MemberDeclaration): ComponentEventMetadata {
  return {
    type: extractBindingType(event, name, accessorOwner, true),
    declaration
  };
}

/**
 * Describes where a member is declared, from the node of its name.
 *
 * @param nameNode - The name of the member.
 * @param sourceFile - The source file declaring the member.
 * @returns The file and the span of the name.
 */
function toMemberDeclaration(nameNode: Identifier, sourceFile: SourceFile): MemberDeclaration {
  return { fileName: sourceFile.fileName, span: { start: nameNode.getStart(sourceFile), end: nameNode.getEnd() } };
}

/**
 * References the type of a class from any file, through an `import()` type of the file declaring it, a generic class with
 * its own type parameters as type arguments, which the type-check of the templates instantiates with the types they give
 * them (see `typeParameters` of `ComponentMetadata`).
 *
 * @param klass - The class to reference.
 * @param sourceFile - The source file declaring the class.
 * @returns The type of the instances of the class, e.g. `import('/src/x.xd.component').XComponent`, or
 *   `import('/src/list.directive').List<Item>` for a generic class, by the name its file exports it with
 *   (`import('/src/x.xd.component').default`).
 */
function getAccessorOwnerType(klass: ClassDeclarationWithName, sourceFile: SourceFile): string {
  return toOwnerType(sourceFile.fileName, findExportedName(klass, klass.name.text, sourceFile) ?? klass.name.text, klass.typeParameters?.map(({ name }) => name.text));
}

/**
 * References the type of the class of a component or of a directive from any file, as {@link getAccessorOwnerType} does
 * while its metadata are extracted: through an `import()` type of the module declaring it.
 *
 * @param metadata - The metadata of the component or of the directive.
 * @param withTypeParameters - Whether a generic class is referenced with its own type parameters as type arguments.
 * @returns The type of the instances of the class, e.g. `import('/src/x.xd.component').XComponent`, or
 *   `import('/src/list.directive').List<Item>` for a generic class whose type parameters are referenced.
 */
export function getOwnerType({ modulePath, className, exportName, typeParameters }: Pick<ComponentOrDirectiveMetadata, 'modulePath' | 'className' | 'exportName' | 'typeParameters'>, withTypeParameters: boolean): string {
  return toOwnerType(modulePath, exportName ?? className, withTypeParameters ? typeParameters?.map(({ name }) => name) : undefined);
}

/**
 * Writes the `import()` type of a class, its module referenced without the TypeScript extension.
 *
 * @param modulePath - The path of the file declaring the class.
 * @param exportName - The name the module exports the class with.
 * @param typeParameters - The names of the type parameters to reference the class with, if any.
 * @returns The type, e.g. `import('/src/list.directive').List<Item>`.
 */
function toOwnerType(modulePath: string, exportName: string, typeParameters: readonly string[] | undefined): string {
  const owner = `import(${toStringLiteral(toTypeCheckModuleSpecifier({ modulePath: modulePath.replaceAll('\\', '/') }))}).${exportName}`;
  return typeParameters?.length ? `${owner}<${typeParameters.join(', ')}>` : owner;
}

/**
 * Builds the type of the value carried by a `@Property` or `@Event` accessor: the `T` of `InputSignal<T>` or `Output<T>`.
 *
 * The type is not copied as written: the templates binding the accessor are type-checked in other files, where the
 * names it uses (imported aliases, types local to its file) do not exist. It is referenced instead through the accessor
 * of its class, so that TypeScript resolves it in the scope of the file declaring it, however deep its type graph goes.
 *
 * @example
 * // @Property('ts') accessor lang!: InputSignal<CodeLang>;
 * ReturnType<import('/src/x.xd.component').XComponent['lang']>
 * // @Event() accessor picked!: Output<Item>;
 * (import('/src/x.xd.component').XComponent['picked'] extends import('@xaendar/core').Output<infer Value> ? Value : never)
 *
 * @param member - The decorated accessor.
 * @param name - The name of the accessor.
 * @param accessorOwner - The type of the class the metadata are extracted for, which declares or inherits the accessor, as referenced from any file (see {@link getAccessorOwnerType}).
 * @param event - Whether the accessor is an `@Event`.
 * @returns The type of the value, `any` for a property and `void` for an event when the accessor declares no type argument.
 */
function extractBindingType(member: PropertyDeclaration, name: string, accessorOwner: string, event: boolean): string {
  const defaultValue = event ? 'void' : 'any';
  const typeNode = member.type;
  if (!typeNode || !isTypeReferenceNode(typeNode) || !typeNode.typeArguments?.length) {
    return defaultValue;
  }

  const accessor = `${accessorOwner}['${name}']`;
  if (!event) {
    return `ReturnType<${accessor}>`;
  }

  // An explicit `Output<void>` emits no payload, like an `Output` without a type argument
  return typeNode.typeArguments[0].kind === SyntaxKind.VoidKeyword ? defaultValue : `(${accessor} extends import('@xaendar/core').Output<infer Value> ? Value : never)`;
}