import globals from 'globals';
import { canHaveDecorators, ClassElement, ClassLikeDeclaration, CompilerOptions, Expression, forEachChild, getDecorators, Identifier, isArrayLiteralExpression, isArrowFunction, isAsExpression, isBinaryExpression, isBindingElement, isCallExpression, isClassDeclaration, isClassStaticBlockDeclaration, isConditionalExpression, isConstructorDeclaration, isElementAccessExpression, isEnumDeclaration, isExportAssignment, isExportDeclaration, isExpressionStatement, isFunctionDeclaration, isFunctionExpression, isFunctionLike, isGetAccessorDeclaration, isIdentifier, isImportClause, isImportDeclaration, isImportSpecifier, isInterfaceDeclaration, isMethodDeclaration, isNamespaceImport, isNewExpression, isNonNullExpression, isNoSubstitutionTemplateLiteral, isNumericLiteral, isObjectLiteralExpression, isParameter, isParenthesizedExpression, isPrefixUnaryExpression, isPropertyAccessExpression, isPropertyAssignment, isPropertyDeclaration, isRegularExpressionLiteral, isSatisfiesExpression, isSetAccessorDeclaration, isShorthandPropertyAssignment, isSpreadAssignment, isSpreadElement, isStringLiteral, isTemplateExpression, isTypeAliasDeclaration, isTypeAssertionExpression, isTypeNode, isTypeOfExpression, isVariableDeclaration, isVariableStatement, Node, ObjectLiteralElementLike, SourceFile, SyntaxKind } from 'typescript';
import type { ExtensionRegistry } from '../../extension/registry/extension-registry.model';
import { isBrowserOnlyGlobal } from '../../generator/utils/generator/generator.utils';
import type { ComponentDeclaration } from '../../types/component-declaration.type';
import type { ResolvedClass } from '../../types/resolved-class.type';
import { isModuleSignal, readsModuleSignal } from '../extract-component-members/extract-component-members.utils';
import { DEFAULT_COMPILER_OPTIONS, getCoreImport, readDecoratorPath, resolveBaseClassOf } from '../resolve-declaration/resolve-declaration.utils';

/**
 * The hooks of a component running in the browser: `onInit` runs there too, and its code cannot be told from one that
 * only prepares the data of the template.
 */
const LIFECYCLE_HOOKS: ReadonlySet<string> = new Set(['onInit', 'afterRender', 'onDestroy']);

/**
 * The decorators of the members of a component that only describe what the server renders too.
 */
const SERVER_DECORATORS: ReadonlySet<string> = new Set(['Property', 'HostAttribute']);

/**
 * The members of a component creating what lives in the browser: the role and the states of the internals are not in the
 * HTML of the server.
 */
const BROWSER_MEMBERS: ReadonlySet<string> = new Set(['attachInternals', 'effect']);

/**
 * The functions of `@xaendar/core` and of `@xaendar/reactivity` creating what lives in the browser: a resource loads there
 * whenever its params change.
 */
const BROWSER_FUNCTIONS: ReadonlySet<string> = new Set(['effect', 'createComponent', 'resource', 'watch']);

/**
 * The functions of `@xaendar/core` and of `@xaendar/reactivity` a field can be initialized with, which read a value and
 * start nothing.
 */
const VALUE_FUNCTIONS: ReadonlySet<string> = new Set(['computed', 'writableComputed', 'getTransferState']);

/**
 * The assignment operators, which make a binary expression change what it reads.
 */
const ASSIGNMENTS = { first: SyntaxKind.FirstAssignment, last: SyntaxKind.LastAssignment };

/**
 * What the modules a component reads are read with: how they are resolved, and the compiler extensions of the project, which
 * declare the signals of the other packages.
 */
type LogicProject = {
  readonly compilerOptions: CompilerOptions;
  readonly registry: ExtensionRegistry | undefined;
};

/**
 * Finds what a component does in the browser, reading its class and the classes it inherits from: the build leaves a
 * component without any such logic as the HTML of the server, if nothing else needs it. The analysis proves that a
 * component is static: what it cannot read counts as logic, as a field initialized by a function of the application,
 * whose code may start anything.
 *
 * @param declaration - The class of the component and its `@WebComponent` decorator.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @param registry - The compiler extensions of the project, which declare the signals of the other packages.
 * @returns What the logic is, for the report of the build, `undefined` when the component has none.
 */
export function findComponentLogic({ klass, decorator }: ComponentDeclaration, compilerOptions: CompilerOptions = DEFAULT_COMPILER_OPTIONS, registry?: ExtensionRegistry): string | undefined {
  const project: LogicProject = { compilerOptions, registry };
  const options = decorator.expression.arguments[0];
  const optionsLogic = options && isObjectLiteralExpression(options) ? findOptionsLogic(options.properties) : 'declares its options through an expression';
  if (optionsLogic) {
    return optionsLogic;
  }

  const visited = new Set<ClassLikeDeclaration>();
  let current: ResolvedClass | undefined = { sourceFile: klass.getSourceFile(), declaration: klass };
  while (current && !visited.has(current.declaration)) {
    visited.add(current.declaration);
    const { sourceFile, declaration } = current;
    const logic = findClassLogic(declaration, sourceFile, project);
    if (logic) {
      return logic;
    }

    const extended = declaration.heritageClauses?.find(clause => clause.token === SyntaxKind.ExtendsKeyword)?.types[0].expression;
    if (!extended || extendsCustomElement(extended, sourceFile)) {
      return undefined;
    }

    current = resolveBaseClassOf(current, compilerOptions);
    // The class of a mixin reads what its function holds, whose code would be evaluated too
    if (!current || current.sourceFile.isDeclarationFile || current.scope) {
      return `extends ${extended.getText(sourceFile)}, whose code cannot be read`;
    }
  }

  return undefined;
}

/**
 * Finds what the file of a component runs by itself when it is evaluated, or loads for its effects: leaving it out of the
 * bundle of the browser would leave that out too.
 *
 * @param sourceFile - The file.
 * @param compilerOptions - Project compiler options, driving how the modules read by the file are resolved.
 * @param registry - The compiler extensions of the project, which declare the signals of the other packages.
 * @returns What it runs, for the report of the build, `undefined` when it only declares.
 */
export function findModuleLogic(sourceFile: SourceFile, compilerOptions: CompilerOptions = DEFAULT_COMPILER_OPTIONS, registry?: ExtensionRegistry): string | undefined {
  const project: LogicProject = { compilerOptions, registry };
  const declared = collectDeclaredNames(sourceFile);
  for (let i = 0; i < sourceFile.statements.length; i++) {
    const statement = sourceFile.statements[i];
    if (isImportDeclaration(statement)) {
      if (!statement.importClause) {
        return `imports ${statement.moduleSpecifier.getText(sourceFile)} for its effects`;
      }
    } else if (isVariableStatement(statement)) {
      const { declarations } = statement.declarationList;
      for (let j = 0; j < declarations.length; j++) {
        const { initializer } = declarations[j];
        // A global only the browser has holds there another value than the server's (`window.innerWidth`)
        if (initializer && (findNodeLogic(initializer, initializer, sourceFile, declared) || !isValue(initializer, sourceFile, declared, project))) {
          return `runs ${declarations[j].name.getText(sourceFile)} when its module is evaluated`;
        }
      }
    } else if (isExportAssignment(statement)) {
      // `export default` of an expression evaluates it
      if (findNodeLogic(statement.expression, statement.expression, sourceFile, declared) || !isValue(statement.expression, sourceFile, declared, project)) {
        return 'runs its default export when its module is evaluated';
      }
    } else if (isClassDeclaration(statement)) {
      const logic = findDeclaredClassLogic(statement, sourceFile, declared, project);
      if (logic) {
        return logic;
      }
    } else if (!isDeclaration(statement)) {
      return 'runs code when its module is evaluated';
    }
  }

  return undefined;
}

/**
 * Finds what a class of a module runs when the module is evaluated, unless it is a component, whose class is read with
 * it (see `findClassLogic`): its decorators (`@Directive` defines the directive, which the templates rendering it need
 * in the browser), its static blocks and the initializers of its static fields.
 *
 * @param declaration - The class.
 * @param sourceFile - The module.
 * @param declared - The names the module declares.
 * @param project - What the modules are read with.
 * @returns What it runs, `undefined` when it only declares or is a component.
 */
function findDeclaredClassLogic(declaration: ClassLikeDeclaration, sourceFile: SourceFile, declared: ReadonlySet<string>, project: LogicProject): string | undefined {
  const decorators = getDecorators(declaration) ?? [];
  const callees = decorators.map(({ expression }) => isCallExpression(expression) ? expression.expression : expression);
  if (callees.some(callee => readDecoratorPath(callee, sourceFile)?.at(-1) === 'WebComponent')) {
    return undefined;
  }

  const name = declaration.name?.text ?? 'its default export';
  if (callees.length) {
    return `declares ${name} with @${callees[0].getText(sourceFile)}`;
  }

  for (let i = 0; i < declaration.members.length; i++) {
    const member = declaration.members[i];
    if (isClassStaticBlockDeclaration(member)) {
      return `runs a static block of ${name} when its module is evaluated`;
    }

    const isStatic = isPropertyDeclaration(member) && member.modifiers?.some(({ kind }) => kind === SyntaxKind.StaticKeyword);
    if (isStatic && member.initializer && (findNodeLogic(member.initializer, member.initializer, sourceFile, declared) || !isValue(member.initializer, sourceFile, declared, project))) {
      return `runs ${name}.${member.name.getText(sourceFile)} when its module is evaluated`;
    }
  }

  return undefined;
}

/**
 * Tells whether a statement of a module only declares something.
 *
 * @param statement - The statement.
 * @returns `true` for a declaration.
 */
function isDeclaration(statement: Node): boolean {
  return isFunctionDeclaration(statement)
    || isInterfaceDeclaration(statement)
    || isTypeAliasDeclaration(statement)
    || isEnumDeclaration(statement)
    || isExportDeclaration(statement);
}

/**
 * Finds what the options of `@WebComponent` ask for in the browser: the host directives, which run there, and any option
 * of `ssr`. A component declaring `ssr` wants to hydrate, when a trigger fires or whatever the build finds.
 *
 * @param properties - The options.
 * @returns What they ask for, `undefined` when they ask for nothing.
 */
function findOptionsLogic(properties: readonly ObjectLiteralElementLike[]): string | undefined {
  for (let i = 0; i < properties.length; i++) {
    const property = properties[i];
    // An option the build cannot name may be any of them
    if (isSpreadAssignment(property)) {
      return 'declares its options through a spread';
    }

    const { name: key } = property;
    const name = isIdentifier(key) || isStringLiteral(key) || isNoSubstitutionTemplateLiteral(key) || isNumericLiteral(key) ? key.text : undefined;
    if (name === undefined) {
      return 'declares an option by a computed name';
    }

    if (name === 'hostDirectives') {
      return 'declares host directives';
    }

    if (name === 'ssr' && !(isPropertyAssignment(property) && isObjectLiteralExpression(property.initializer) && !property.initializer.properties.length)) {
      return 'declares the ssr option';
    }
  }

  return undefined;
}

/**
 * Tells whether the class a component extends is `CustomElement` of `@xaendar/core`, where the chain of its classes ends,
 * or the class `customElementOf` of `@xaendar/core` creates on a native class, which shares its code.
 *
 * @param extended - The expression of the `extends` clause.
 * @param sourceFile - The file of the class.
 * @returns `true` for `CustomElement` and `customElementOf(…)`.
 */
function extendsCustomElement(extended: Expression, sourceFile: SourceFile): boolean {
  return isCallExpression(extended)
    ? isIdentifier(extended.expression) && getCoreImport(extended.expression, sourceFile) === 'customElementOf'
    : isIdentifier(extended) && getCoreImport(extended, sourceFile) === 'CustomElement';
}

/**
 * Finds what a class of a component does in the browser.
 *
 * @param declaration - The class.
 * @param sourceFile - The file of the class.
 * @param project - What the modules are read with.
 * @returns What it does, `undefined` when it does nothing.
 */
function findClassLogic(declaration: ClassLikeDeclaration, sourceFile: SourceFile, project: LogicProject): string | undefined {
  // A decorator of the class other than `@WebComponent`, as `@Provide`, runs in the browser
  const decorators = getDecorators(declaration);
  for (let i = 0; decorators && i < decorators.length; i++) {
    const { expression } = decorators[i];
    const callee = isCallExpression(expression) ? expression.expression : expression;
    if (readDecoratorPath(callee, sourceFile)?.at(-1) !== 'WebComponent') {
      return `declares @${(isPropertyAccessExpression(callee) ? callee.expression : callee).getText(sourceFile)}`;
    }
  }

  const declared = collectDeclaredNames(sourceFile);
  for (let i = 0; i < declaration.members.length; i++) {
    const logic = findMemberLogic(declaration.members[i], sourceFile, declared, project);
    if (logic) {
      return logic;
    }
  }

  return undefined;
}

/**
 * Finds what a member of a class does in the browser.
 *
 * @param member - The member.
 * @param sourceFile - The file of the class.
 * @param declared - The names the file declares, which are not globals.
 * @param project - What the modules are read with.
 * @returns What it does, `undefined` when it does nothing.
 */
function findMemberLogic(member: ClassElement, sourceFile: SourceFile, declared: ReadonlySet<string>, project: LogicProject): string | undefined {
  if (isClassStaticBlockDeclaration(member)) {
    return 'runs code in a static block';
  }

  if (isConstructorDeclaration(member)) {
    const runsCode = member.body?.statements.some(statement => !(isExpressionStatement(statement) && isCallExpression(statement.expression) && statement.expression.expression.kind === SyntaxKind.SuperKeyword));
    return runsCode ? 'runs code in its constructor' : undefined;
  }

  const decorator = findBrowserDecorator(member, sourceFile);
  if (decorator) {
    return `declares ${decorator}`;
  }

  const name = member.name?.getText(sourceFile);
  if (name && LIFECYCLE_HOOKS.has(name)) {
    return `declares ${name}`;
  }

  if (isPropertyDeclaration(member)) {
    return member.initializer ? findInitializerLogic(name!, member.initializer, sourceFile, declared, project) : undefined;
  }

  const body = (isMethodDeclaration(member) || isGetAccessorDeclaration(member) || isSetAccessorDeclaration(member)) ? member.body : undefined;
  return body && findBodyLogic(body, sourceFile, declared, project);
}

/**
 * Finds a decorator of a member that needs the browser.
 *
 * @param member - The member.
 * @param sourceFile - The file of the class.
 * @returns The decorator as written, `undefined` when there is none.
 */
function findBrowserDecorator(member: ClassElement, sourceFile: SourceFile): string | undefined {
  const decorators = canHaveDecorators(member) ? getDecorators(member) : undefined;
  if (decorators?.length) {
    for (let i = 0; i < decorators.length; i++) {
      const { expression } = decorators[i];
      const callee = isCallExpression(expression) ? expression.expression : expression;
      const root = isPropertyAccessExpression(callee) ? callee.expression : callee;
      // Imported under another name or through a namespace too
      const [name] = readDecoratorPath(callee, sourceFile) ?? [];
      if (!name || !SERVER_DECORATORS.has(name)) {
        return `@${root.getText(sourceFile)}`;
      }
    }
  }

  return undefined;
}

/**
 * Finds what the initializer of a field does in the browser: creating a signal, which is written at least once, or
 * running code the build cannot read.
 *
 * @param name - The name of the field.
 * @param initializer - The initializer.
 * @param sourceFile - The file of the class.
 * @param declared - The names the file declares, which are not globals.
 * @param project - What the modules are read with.
 * @returns What it does, `undefined` when it computes a value.
 */
function findInitializerLogic(name: string, initializer: Expression, sourceFile: SourceFile, declared: ReadonlySet<string>, project: LogicProject): string | undefined {
  if (isCallExpression(initializer) && isIdentifier(initializer.expression) && getCoreImport(initializer.expression, sourceFile) === 'signal') {
    return `creates the signal ${name}`;
  }

  // A global only the browser has holds there another value than the server's (`location.pathname`)
  const reads = findNodeLogic(initializer, initializer, sourceFile, declared);
  if (reads) {
    return reads;
  }

  return isValue(initializer, sourceFile, declared, project) ? undefined : `runs code to initialize ${name}`;
}

/**
 * Tells whether an expression only computes a value out of what the build can read: literals and what is built from
 * them, the names it reads, unless they are signals of a module, the functions of ECMAScript, `computed`,
 * `writableComputed`, and functions doing nothing in the browser. Anything else may start something.
 *
 * @param node - The expression.
 * @param sourceFile - The file of the expression.
 * @param declared - The names the file declares, which are not globals.
 * @param project - What the modules are read with.
 * @returns `true` when it only computes a value.
 */
function isValue(node: Expression, sourceFile: SourceFile, declared: ReadonlySet<string>, project: LogicProject): boolean {
  if (isLiteral(node) || node.kind === SyntaxKind.ThisKeyword) {
    return true;
  }

  if (isIdentifier(node)) {
    return !isModuleSignal(node, sourceFile, project.compilerOptions, project.registry);
  }

  if (isPropertyAccessExpression(node)) {
    return isValue(node.expression, sourceFile, declared, project) && !isModuleSignal(node, sourceFile, project.compilerOptions, project.registry);
  }

  if (isParenthesizedExpression(node) || isAsExpression(node) || isSatisfiesExpression(node) || isNonNullExpression(node) || isTypeAssertionExpression(node) || isTypeOfExpression(node) || isSpreadElement(node)) {
    return isValue(node.expression, sourceFile, declared, project);
  }

  if (isElementAccessExpression(node)) {
    return isValue(node.expression, sourceFile, declared, project) && isValue(node.argumentExpression, sourceFile, declared, project);
  }

  if (isPrefixUnaryExpression(node)) {
    return node.operator !== SyntaxKind.PlusPlusToken && node.operator !== SyntaxKind.MinusMinusToken && isValue(node.operand, sourceFile, declared, project);
  }

  if (isBinaryExpression(node)) {
    const { kind } = node.operatorToken;
    return !(kind >= ASSIGNMENTS.first && kind <= ASSIGNMENTS.last) && isValue(node.left, sourceFile, declared, project) && isValue(node.right, sourceFile, declared, project);
  }

  if (isConditionalExpression(node)) {
    return isValue(node.condition, sourceFile, declared, project) && isValue(node.whenTrue, sourceFile, declared, project) && isValue(node.whenFalse, sourceFile, declared, project);
  }

  if (isTemplateExpression(node)) {
    return node.templateSpans.every(({ expression }) => isValue(expression, sourceFile, declared, project));
  }

  if (isArrayLiteralExpression(node)) {
    return node.elements.every(part => isValue(part, sourceFile, declared, project));
  }

  if (isObjectLiteralExpression(node)) {
    return node.properties.every(property => isValueProperty(property, sourceFile, declared, project));
  }

  if (isArrowFunction(node) || isFunctionExpression(node)) {
    return !findBodyLogic(node.body, sourceFile, declared, project);
  }

  if (isCallExpression(node) || isNewExpression(node)) {
    return isKnownFunction(node.expression, sourceFile) && (node.arguments?.every(part => isValue(part, sourceFile, declared, project)) ?? true);
  }

  return false;
}

/**
 * Tells whether a node is a literal.
 *
 * @param node - The node.
 * @returns `true` for a literal.
 */
function isLiteral(node: Node): boolean {
  return isStringLiteral(node)
    || isNoSubstitutionTemplateLiteral(node)
    || isNumericLiteral(node)
    || isRegularExpressionLiteral(node)
    || node.kind === SyntaxKind.BigIntLiteral
    || node.kind === SyntaxKind.TrueKeyword
    || node.kind === SyntaxKind.FalseKeyword
    || node.kind === SyntaxKind.NullKeyword;
}

/**
 * Tells whether a property of an object literal only computes a value.
 *
 * @param property - The property.
 * @param sourceFile - The file of the property.
 * @param declared - The names the file declares, which are not globals.
 * @param project - What the modules are read with.
 * @returns `true` when it only computes a value.
 */
function isValueProperty(property: ObjectLiteralElementLike, sourceFile: SourceFile, declared: ReadonlySet<string>, project: LogicProject): boolean {
  if (isPropertyAssignment(property)) {
    return isValue(property.initializer, sourceFile, declared, project);
  }

  if (isSpreadAssignment(property)) {
    return isValue(property.expression, sourceFile, declared, project);
  }

  return isShorthandPropertyAssignment(property) && isValue(property.name, sourceFile, declared, project);
}

/**
 * Tells whether a function only computes a value: one of ECMAScript, reached from its global (`Math.max`,
 * `Object.keys`), or one of `@xaendar/core` or `@xaendar/reactivity` reading one.
 *
 * @param callee - The expression of the function.
 * @param sourceFile - The file of the call.
 * @returns `true` when it only computes a value.
 */
function isKnownFunction(callee: Expression, sourceFile: SourceFile): boolean {
  let root = callee;
  while (isPropertyAccessExpression(root)) {
    root = root.expression;
  }

  if (!isIdentifier(root)) {
    return false;
  }

  return Object.hasOwn(globals.builtin, root.text) || VALUE_FUNCTIONS.has(getCoreImport(root, sourceFile)!);
}

/**
 * Finds what a body runs in the browser: the effects and the components it creates, the globals only the browser has it
 * reads, guarded by `typeof` too, since a value read there differs from the one of the server, and the signals of a
 * module, which the rest of the page writes.
 *
 * What only the template calls runs on the server: the calls to other functions are left alone, since they compute what
 * the template renders.
 *
 * @param body - The body.
 * @param sourceFile - The file of the body.
 * @param declared - The names the file declares, which are not globals.
 * @param project - What the modules are read with.
 * @returns What it runs, `undefined` when it runs nothing of that.
 */
function findBodyLogic(body: Node, sourceFile: SourceFile, declared: ReadonlySet<string>, project: LogicProject): string | undefined {
  return findNodeLogic(body, body, sourceFile, declared) ?? (readsModuleSignal(body, sourceFile, project.compilerOptions, project.registry) ? 'reads a signal of a module' : undefined);
}

/**
 * Finds what a node of a body, or a node it holds, runs in the browser: an effect, a component it creates, a global only
 * the browser has it reads (see `findBodyLogic`).
 *
 * @param node - The node.
 * @param parent - The parent of the node, the node itself for the body.
 * @param sourceFile - The file of the body.
 * @param declared - The names the file declares, which are not globals.
 * @returns The first thing it runs, `undefined` when it runs nothing of that.
 */
function findNodeLogic(node: Node, parent: Node, sourceFile: SourceFile, declared: ReadonlySet<string>): string | undefined {
  if (isTypeNode(node)) {
    return undefined;
  }

  if (isPropertyAccessExpression(node) && node.expression.kind === SyntaxKind.ThisKeyword && BROWSER_MEMBERS.has(node.name.text)) {
    return `calls ${node.name.text}`;
  }

  if (isCallExpression(node) && isIdentifier(node.expression)) {
    const name = getCoreImport(node.expression, sourceFile);
    if (name && BROWSER_FUNCTIONS.has(name)) {
      return `calls ${name}`;
    }
  }

  if (isIdentifier(node) && isBrowserOnlyGlobal(node.text) && !declared.has(node.text) && !isMemberName(node, parent)) {
    return `reads the global ${node.text}`;
  }

  return forEachChild(node, child => findNodeLogic(child, node, sourceFile, declared));
}

/**
 * Tells whether an identifier names a member instead of reading a variable: `name` in `user.name` and in `{ name: 1 }`.
 *
 * @param node - The identifier.
 * @param parent - The parent of the identifier.
 * @returns `true` when it names a member.
 */
function isMemberName(node: Identifier, parent: Node): boolean {
  return (isPropertyAccessExpression(parent) || isPropertyAssignment(parent)) && parent.name === node;
}

/**
 * Collects the names a file declares: what it imports, its parameters, its variables and its functions, wherever they
 * are. A name declared somewhere in the file is taken for that one everywhere: `name` and `status` are globals of the
 * browser, and common names of a parameter.
 *
 * @param sourceFile - The file.
 * @returns The names.
 */
function collectDeclaredNames(sourceFile: SourceFile): ReadonlySet<string> {
  const names = new Set<string>();
  collectNames(sourceFile, names);
  return names;
}

/**
 * Collects the names a node, and the nodes it holds, declare (see `collectDeclaredNames`).
 *
 * @param node - The node.
 * @param names - The names, filled.
 */
function collectNames(node: Node, names: Set<string>): void {
  if (isParameter(node) || isVariableDeclaration(node) || isBindingElement(node) || isImportSpecifier(node) || isNamespaceImport(node) || isImportClause(node) || (isFunctionLike(node) && !isClassMember(node))) {
    const { name } = node as Node & { name?: Node };
    if (name && isIdentifier(name)) {
      names.add(name.text);
    }
  }

  forEachChild(node, child => collectNames(child, names));
}

/**
 * Tells whether a node is a member of a class, whose name is not a variable.
 *
 * @param node - The node.
 * @returns `true` for a method or an accessor.
 */
function isClassMember(node: Node): boolean {
  return isMethodDeclaration(node) || isGetAccessorDeclaration(node) || isSetAccessorDeclaration(node);
}
