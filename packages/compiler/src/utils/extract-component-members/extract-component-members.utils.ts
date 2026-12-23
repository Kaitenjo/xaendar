import { ClassElement, CompilerOptions, EntityName, Expression, FunctionDeclaration, Identifier, ModifierFlags, Node, ParameterPropertyDeclaration, PropertyDeclaration, SourceFile, Statement, SyntaxKind, TypeNode, VariableDeclaration, forEachChild, getCombinedModifierFlags, isArrowFunction, isCallExpression, isFunctionDeclaration, isFunctionExpression, isGetAccessorDeclaration, isIdentifier, isImportDeclaration, isImportTypeNode, isLiteralTypeNode, isMethodDeclaration, isNamespaceImport, isParameter, isPropertyAccessExpression, isPropertyDeclaration, isQualifiedName, isStringLiteralLike, isTypeReferenceNode, isVariableStatement } from 'typescript';
import { BUILTIN_SIGNAL_MODULES } from '../../costants/builtin-signal-modules.constant';
import type { ExtensionRegistry } from '../../extension/registry/extension-registry.model';
import { GLOBAL_IDENTIFIERS } from '../../generator/utils/generator/generator.utils';
import type { ComponentMembers } from '../../types/component-members.type';
import type { DeclarationFinder } from '../../types/declaration-finder.type';
import type { MemberReads } from '../../types/member-reads.type';
import type { ResolutionContext } from '../../types/resolution-context.type';
import type { ResolvedClass } from '../../types/resolved-class.type';
import type { ResolvedDeclaration } from '../../types/resolved-declaration.type';
import type { SignalImportBindings } from '../../types/signal-import-bindings.type';
import type { ClassDeclarationWithName } from '../../types/typescript-decorator-nodes/class-declaration-with-name.type';
import { getNativeClassMembers, HTML_ELEMENT } from '../dom-members/dom-members.utils';
import { findNativeClass } from '../metadata/metadata.utils';
import { DEFAULT_COMPILER_OPTIONS, clearSourceFileCache, getClassMembers, isExportedAs, resolveBaseClass, resolveModuleExport, resolveReference } from '../resolve-declaration/resolve-declaration.utils';

/**
 * State shared by every step of the reading of the signals of a class or of a module: how the modules are resolved, and
 * which exports make a member a signal, by module (see `ExtensionRegistry.signalModules`).
 */
type SignalResolutionContext = ResolutionContext & { readonly signalModules: ReadonlyMap<string, ReadonlySet<string>> };

/**
 * Finds the function declarations of a file: the module functions a template imports.
 */
const FUNCTION_FINDER: DeclarationFinder<FunctionDeclaration> = {
  local: (statement, localName) => isFunctionDeclaration(statement) && statement.name?.text === localName ? statement : undefined,
  exported: (statement, exportedName) => isFunctionDeclaration(statement) && isExportedAs(statement, exportedName) ? statement : undefined
};

/**
 * Finds the module-level variable declarations of a file: the module signals a member can be initialised with.
 */
const VARIABLE_FINDER: DeclarationFinder<VariableDeclaration> = {
  local: (statement, localName) => findVariable(statement, localName),
  exported: (statement, exportedName) => isVariableStatement(statement) && statement.modifiers?.some(modifier => modifier.kind === SyntaxKind.ExportKeyword) ? findVariable(statement, exportedName) : undefined
};

/**
 * Statically resolves the class members of a component (including those
 * inherited from a base class — possibly from a pre-compiled library with
 * only `.d.ts` available) that change how its template is compiled, without any
 * type-checker/`Program`: those backed by a signal or reading one, and those
 * named like a global identifier, which they shadow in the template.
 *
 * Walks the `extends` chain: a base class can be declared in the same file,
 * or imported (also through a namespace import, e.g. `extends ns.Base`) from
 * a project file, an npm package or a TypeScript path alias, all resolved with
 * the TypeScript module resolution. Re-exports (`export { X } from`,
 * `export * from`, `export { X }`, `export default X`) are followed until the
 * class declaration is found. `.d.ts` files never carry initializers,
 * so for them only the explicit type-annotation shape
 * (`declare x: Signal<T>` / `accessor x: InputSignal<T>`) is meaningful —
 * which `isSignalMember` already handles.
 *
 * A member initialised with a module-level signal (`count = count`,
 * `count = store.count`) is a signal member too: the variable is resolved
 * the same way, through imports and re-exports, and must be initialised
 * through a signal function, typed as a signal, or itself initialised
 * with a module-level signal. No annotation is needed on the member.
 *
 * The methods and getters whose body reads one of those members, a module
 * signal or another such method are listed too: a template binding calling
 * them is reactive. Calls that can't be traced back to a signal don't count.
 *
 * Unresolvable ancestors (missing file, class expressions, mixins, etc.) are
 * skipped silently: this can only ever produce a false negative for THAT
 * ancestor's own members, which degrades to the existing conservative
 * default (treated as reactive), never to an incorrect "not a signal".
 *
 * @param sourceFile - Parsed TypeScript source of the component file being compiled.
 * @param classDeclaration - Declaration of the class to be compiled.
 * @param compilerOptions - Project compiler options, driving how the modules
 *   declaring the base classes are resolved (e.g. `paths` aliases).
 * @param registry - The compiler extensions of the project, which declare the signals of the other packages (`httpResource`
 *   of `@xaendar/http`): without it only the ones of core are read.
 * @returns The reactive members (signal members and reactive methods) and the members shadowing a global,
 *   each listed once, and the files read to resolve them.
 */
export function extractComponentMembers(sourceFile: SourceFile, classDeclaration: ClassDeclarationWithName, compilerOptions = DEFAULT_COMPILER_OPTIONS, registry?: ExtensionRegistry): ComponentMembers {
  const context = createContext(compilerOptions, registry);
  context.visitedClasses.add(classDeclaration);

  const chain = collectClassChain({ sourceFile, declaration: classDeclaration }, context);
  const signals = collectSignalMembers(chain, context);
  const reactiveMembers = [...signals, ...collectReactiveMethods(chain, new Set(signals), context)];
  const shadowingMembers = [...new Set([...collectNativeShadowingMembers(chain[0], compilerOptions), ...collectShadowingMembers(chain)])];
  return { reactiveMembers, shadowingMembers, dependencies: [...context.dependencies] };
}

/**
 * Creates the state of an extraction.
 *
 * @param compilerOptions - Project compiler options, driving how the modules are resolved.
 * @param registry - The compiler extensions of the project, which declare the signals of the other packages.
 * @returns The state.
 */
function createContext(compilerOptions: CompilerOptions, registry: ExtensionRegistry | undefined): SignalResolutionContext {
  return { compilerOptions, dependencies: new Set(), visitedClasses: new Set(), signalModules: registry?.signalModules ?? BUILTIN_SIGNAL_MODULES };
}

/**
 * Collects the members a component inherits from the native class it extends (`HTMLElement`, through `CustomElement`,
 * or the class `customElementOf(…)` gives it) and from `Object.prototype`, which no declaration of a class gives, named
 * like a global identifier: `focus`, `scrollTo`, `dispatchEvent`, the `on…` handlers, `toString`. A template reading
 * one of them reads the member, as a handler calling it calls the method of the component, not the one of `window`.
 *
 * @param farthest - The farthest base class of the chain that could be resolved.
 * @param compilerOptions - Project compiler options, driving how the modules declaring the base classes are resolved.
 * @returns The names of the members.
 */
function collectNativeShadowingMembers(farthest: ResolvedClass, compilerOptions: CompilerOptions): string[] {
  const members = [...getNativeClassMembers(findNativeClass(farthest, compilerOptions) ?? HTML_ELEMENT), ...Object.getOwnPropertyNames(Object.prototype)];
  return members.filter(name => GLOBAL_IDENTIFIERS.has(name));
}

/**
 * Collects the instance members of an inheritance chain named like a global identifier: a template
 * reading one of those names reads the member, not the global.
 *
 * @param chain - The inheritance chain, the farthest base class first.
 * @returns The names of the members, each listed once, inherited ones first.
 */
function collectShadowingMembers(chain: readonly ResolvedClass[]): string[] {
  const members = chain.flatMap(({ declaration }) => getClassMembers(declaration).flatMap(member => {
    const isStatic = !!(getCombinedModifierFlags(member) & ModifierFlags.Static);
    return isNamedMember(member) && !isStatic && GLOBAL_IDENTIFIERS.has(member.name.text) ? [member.name.text] : [];
  }));
  return [...new Set(members)];
}

/**
 * Collects the inheritance chain of `klass`, skipping the base classes that can't be resolved.
 *
 * @param klass - The class whose chain is collected.
 * @param context - State of the current extraction.
 * @returns The classes of the chain, the farthest base class first and `klass` last.
 */
function collectClassChain(klass: ResolvedClass, context: SignalResolutionContext): ResolvedClass[] {
  const base = resolveBaseClass(klass, context);
  if (!base || context.visitedClasses.has(base.declaration)) {
    return [klass];
  }

  context.visitedClasses.add(base.declaration);
  return [...collectClassChain(base, context), klass];
}

/**
 * Collects the signal fields of an inheritance chain. A member declared again overrides the inherited one:
 * it is a signal member only if the class declaring it again makes it one.
 *
 * @param chain - The inheritance chain, the farthest base class first.
 * @param context - State of the current extraction.
 * @returns The signal fields, each listed once, inherited ones first.
 */
function collectSignalMembers(chain: readonly ResolvedClass[], context: SignalResolutionContext): string[] {
  let members = new Array<string>();
  for (let i = 0; i < chain.length; i++) {
    const klass = chain[i];
    const declared = new Set(getClassMembers(klass.declaration).flatMap(member => isNamedMember(member) ? [member.name.text] : []));
    members = [...new Set([...members.filter(name => !declared.has(name)), ...extractOwnSignalMembers(klass, context)])];
  }
  return members;
}

/**
 * Collects the reactive methods and getters of an inheritance chain: those whose body reads a signal field
 * (`this.count()`), a module signal (`count()`) or another reactive method or getter (`this.total()`, `this.label`).
 * Calls that can't be traced back to a signal, as those to functions of other modules or to members of other
 * objects, don't make a method reactive. A member declared again overrides the inherited one.
 *
 * @param chain - The inheritance chain, the farthest base class first.
 * @param signals - The signal fields of the chain.
 * @param context - State of the current extraction.
 * @returns The names of the reactive methods and getters, in declaration order, inherited ones first.
 */
function collectReactiveMethods(chain: readonly ResolvedClass[], signals: ReadonlySet<string>, context: SignalResolutionContext): string[] {
  const methods = new Map<string, MemberReads>();
  for (let i = 0; i < chain.length; i++) {
    const { sourceFile, declaration } = chain[i];
    const members = getClassMembers(declaration);
    for (let j = 0; j < members.length; j++) {
      const member = members[j];
      if (!isNamedMember(member)) {
        continue;
      }

      methods.delete(member.name.text);
      if ((isMethodDeclaration(member) || isGetAccessorDeclaration(member)) && member.body) {
        methods.set(member.name.text, collectMemberReads(member.body, sourceFile, isGetAccessorDeclaration(member), context));
      }
    }
  }

  // A method is reactive when it reads a reactive member, which may be a method found reactive later on
  const reactive = new Set(signals);
  let changed = true;
  while (changed) {
    changed = false;
    for (const [name, reads] of methods) {
      if (!reactive.has(name) && readsReactiveMember(reads, reactive, methods)) {
        reactive.add(name);
        changed = true;
      }
    }
  }

  return [...methods.keys()].filter(name => reactive.has(name) && !signals.has(name));
}

/**
 * Collects what the body of a method or of a getter reads: the members it calls and accesses through `this`,
 * and whether it calls a module signal.
 *
 * @param body - The body of the method or of the getter.
 * @param sourceFile - The file declaring the method.
 * @param getter - Whether the member is a getter.
 * @param context - State of the current extraction.
 * @returns What the body reads.
 */
function collectMemberReads(body: Node, sourceFile: SourceFile, getter: boolean, context: SignalResolutionContext): MemberReads {
  const reads: MemberReads = { getter, calls: new Set(), accesses: new Set(), readsModuleSignal: false };
  collectReadsIn(body, sourceFile, context, reads);
  return reads;
}

/**
 * Collects what a node of the body of a method or of a getter, and the nodes it holds, read (see `collectMemberReads`).
 *
 * @param node - The node.
 * @param sourceFile - The file declaring the method.
 * @param context - State of the current extraction.
 * @param reads - What the body reads, filled.
 */
function collectReadsIn(node: Node, sourceFile: SourceFile, context: SignalResolutionContext, reads: MemberReads): void {
  if (isPropertyAccessExpression(node) && node.expression.kind === SyntaxKind.ThisKeyword) {
    const calls = isCallExpression(node.parent) && node.parent.expression === node;
    (calls ? reads.calls : reads.accesses).add(node.name.text);
  } else if (isCallExpression(node) && isIdentifier(node.expression) && !reads.readsModuleSignal) {
    reads.readsModuleSignal = isSignalReference(sourceFile, node.expression, context, new Set());
  }

  forEachChild(node, child => collectReadsIn(child, sourceFile, context, reads));
}

/**
 * Checks whether a method or a getter reads a reactive member: calls a signal field or a reactive method, or accesses
 * a reactive getter.
 *
 * @param reads - What the body of the method or of the getter reads.
 * @param reactive - The members known to be reactive so far.
 * @param methods - What the methods and the getters of the chain read, by name.
 * @returns `true` if the member reads a reactive member.
 */
function readsReactiveMember(reads: MemberReads, reactive: ReadonlySet<string>, methods: ReadonlyMap<string, MemberReads>): boolean {
  return reads.readsModuleSignal
    || [...reads.calls].some(name => reactive.has(name) && !methods.get(name)?.getter)
    || [...reads.accesses].some(name => reactive.has(name) && !!methods.get(name)?.getter);
}

/**
 * Tells whether a class member is declared with a plain name, as `count` and not `['count']`.
 *
 * @param member - The class member.
 * @returns `true` if the member has an identifier as name.
 */
function isNamedMember(member: ClassElement | ParameterPropertyDeclaration): member is (ClassElement | ParameterPropertyDeclaration) & { name: Identifier } {
  return !!member.name && isIdentifier(member.name);
}

/**
 * Finds the variable named `name` declared by `statement`.
 *
 * @param statement - The statement to inspect.
 * @param name - The name of the variable.
 * @returns The variable declaration, or `undefined` if `statement` doesn't declare it.
 */
function findVariable(statement: Statement, name: string): VariableDeclaration | undefined {
  if (!isVariableStatement(statement)) {
    return;
  }

  return statement.declarationList.declarations.find(declaration => isIdentifier(declaration.name) && declaration.name.text === name);
}

/**
 * Collects the local names the signal modules, and their signal exports, are imported under in `sourceFile`.
 *
 * @param sourceFile - The file whose imports are inspected.
 * @param signalModules - The exports that make a member a signal, by module.
 * @returns The named bindings of the signal exports and the namespace bindings of the signal modules.
 */
function collectSignalImportBindings(sourceFile: SourceFile, signalModules: SignalResolutionContext['signalModules']): SignalImportBindings {
  const named = new Set<string>();
  const namespaces = new Map<string, ReadonlySet<string>>();

  forEachChild(sourceFile, node => {
    if (!isImportDeclaration(node) || !isStringLiteralLike(node.moduleSpecifier)) {
      return;
    }

    const signalExports = signalModules.get(node.moduleSpecifier.text);
    if (!signalExports) {
      return;
    }

    const namedBindings = node.importClause?.namedBindings;
    if (!namedBindings) {
      return
    }

    if (isNamespaceImport(namedBindings)) {
      namespaces.set(namedBindings.name.text, signalExports);
    } else {
      for (let i = 0; i < namedBindings.elements.length; i++) {
        // import { signal as createSignal } from '@xaendar/core/signals';
        const { name, propertyName } = namedBindings.elements[i];
        if (signalExports.has((propertyName ?? name).text)) {
          named.add(name.text);
        }
      }
    }
  });

  return { named, namespaces };
}

/**
 * Extracts the signal members declared by a class itself, ignoring inherited ones.
 *
 * @param klass - The class whose members are inspected, with the file declaring it.
 * @param context - State of the current extraction.
 * @returns The names of the own signal members.
 */
function extractOwnSignalMembers({ sourceFile, declaration }: ResolvedClass, context: SignalResolutionContext): string[] {
  const bindings = collectSignalImportBindings(sourceFile, context.signalModules);
  const result = new Array<string>();
  const members = getClassMembers(declaration);
  for (let i = 0; i < members.length; i++) {
    const member = members[i];
    if ((isPropertyDeclaration(member) || isParameter(member)) && isIdentifier(member.name) && isSignalMember(member, sourceFile, bindings, context)) {
      result.push(member.name.text);
    }
  }
  return result;
}

/**
 * Checks whether `member` is initialised through a signal function, typed as a signal,
 * or initialised with a module-level signal (`count = count`, `count = store.count`).
 *
 * @param member - The property declaration to check.
 * @param sourceFile - The file declaring the member.
 * @param bindings - The signal module bindings of the file declaring the member.
 * @param context - State of the current extraction.
 * @returns `true` if the member is backed by a signal.
 */
function isSignalMember(member: PropertyDeclaration | ParameterPropertyDeclaration, sourceFile: SourceFile, bindings: SignalImportBindings, context: SignalResolutionContext): boolean {
  /*
    A signal type makes the member a signal member whatever initialises it: the @Property accessors,
    declared without initializer, and members initialised by a function returning a signal
    (`log: Signal<string> = createLog()`)
  */
  if (member.type && isSignalType(member.type, bindings, context.signalModules)) {
    return true;
  }

  if (!member.initializer) {
    return false;
  }

  // Handle initialization by function: input, computed, etc...
  if (isCallExpression(member.initializer)) {
    return resolvesToSignalBinding(member.initializer.expression, bindings);
  }

  /*
    import { count } from './cart.store';

    class Foo {
      count = count;
    }
  */
  return isSignalReference(sourceFile, member.initializer, context, new Set());
}

/**
 * Checks whether `expression` refers to a module-level signal: a variable, declared in the file
 * or imported into it, initialised through a signal function, typed as a signal, or itself
 * initialised with a module-level signal.
 *
 * @param sourceFile - The file containing the expression.
 * @param expression - The expression to check.
 * @param context - State of the current extraction.
 * @param visitedVariables - Variables already visited, to stop on circular initialisations.
 * @returns `true` if `expression` refers to a module-level signal.
 */
function isSignalReference(sourceFile: SourceFile, expression: Expression, context: SignalResolutionContext, visitedVariables: Set<VariableDeclaration>): boolean {
  const variable = resolveReference(sourceFile, expression, VARIABLE_FINDER, context, new Set());
  return !!variable && isSignalVariable(variable, context, visitedVariables);
}

/**
 * Checks whether a module-level variable is a signal: initialised through a signal function, typed as a signal, or
 * initialised with another module-level signal.
 *
 * @param variable - The variable, with the file declaring it.
 * @param context - State of the current extraction.
 * @param visitedVariables - Variables already visited, to stop on circular initialisations.
 * @returns `true` if the variable is a signal.
 */
function isSignalVariable(variable: ResolvedDeclaration<VariableDeclaration>, context: SignalResolutionContext, visitedVariables: Set<VariableDeclaration>): boolean {
  if (visitedVariables.has(variable.declaration)) {
    return false;
  }
  visitedVariables.add(variable.declaration);

  const { declaration } = variable;
  const bindings = collectSignalImportBindings(variable.sourceFile, context.signalModules);
  if (declaration.type) {
    return isSignalType(declaration.type, bindings, context.signalModules);
  }

  if (!declaration.initializer) {
    return false;
  }

  return isCallExpression(declaration.initializer)
    ? resolvesToSignalBinding(declaration.initializer.expression, bindings)
    : isSignalReference(variable.sourceFile, declaration.initializer, context, visitedVariables);
}

/**
 * Checks whether the callee `expr` of a member initializer is a signal function.
 *
 * @param expr - The called expression.
 * @param bindings - The signal module bindings of the file declaring the member.
 * @returns `true` if `expr` refers to a signal module export.
 */
function resolvesToSignalBinding(expr: Expression, bindings: SignalImportBindings): boolean {
  /*
    import { signal } from '@xaendar/core/signals';

    class Foo {
      x = signal(false);
    }
  */
  if (isIdentifier(expr)) {
    return bindings.named.has(expr.text);
  }

  /*
    import * as signals from '@xaendar/core/signals';

    class Foo {
      x = signals.signal(false);
      y = signals.computed(() => ...);
    }
  */
  if (isPropertyAccessExpression(expr) && isIdentifier(expr.expression)) {
    return !!bindings.namespaces.get(expr.expression.text)?.has(expr.name.text);
  }

  return false;
}

/**
 * Checks whether the annotation of a member or of a variable is a signal type: a type of a signal module, referenced
 * through the import of the file, or through an import type, as declaration files write the types they infer.
 *
 * @example
 * count: Signal<number>                                     // import { Signal } from '@xaendar/core/signals'
 * count: signals.Signal<number>                             // import * as signals from '@xaendar/core/signals'
 * count: import('@xaendar/core/signals').Signal<number>     // a declaration file
 *
 * @param type - The annotation.
 * @param bindings - The signal module bindings of the file declaring the member or the variable.
 * @param signalModules - The exports that make a member a signal, by module, which an import type names.
 * @returns `true` if the annotation is a type of a signal module.
 */
function isSignalType(type: TypeNode, bindings: SignalImportBindings, signalModules: SignalResolutionContext['signalModules']): boolean {
  if (isTypeReferenceNode(type)) {
    return resolvesEntityNameToSignalBinding(type.typeName, bindings);
  }

  return isImportTypeNode(type) && !type.isTypeOf && !!type.qualifier && isIdentifier(type.qualifier) && isLiteralTypeNode(type.argument) && isStringLiteralLike(type.argument.literal) && !!signalModules.get(type.argument.literal.text)?.has(type.qualifier.text);
}

/**
 * Checks whether the type name `entityName` of a member annotation is a signal type.
 *
 * @param entityName - The referenced type name.
 * @param bindings - The signal module bindings of the file declaring the member.
 * @returns `true` if `entityName` refers to a signal module export.
 */
function resolvesEntityNameToSignalBinding(entityName: EntityName, bindings: SignalImportBindings): boolean {
  /*
    import { InputSignal } from '@xaendar/core/signals';

    class Foo {
      @Property(false)
      accessor x!: InputSignal<boolean>
    }
  */
  if (isIdentifier(entityName)) {
    return bindings.named.has(entityName.text);
  }

  /*
    import * as signals from '@xaendar/core/signals';

    class Foo {
      @Property(false)
      accessor x!: signals.InputSignal<boolean>
    }
  */
  if (isQualifiedName(entityName) && isIdentifier(entityName.left)) {
    return !!bindings.namespaces.get(entityName.left.text)?.has(entityName.right.text);
  }

  return false;
}

/**
 * Tells whether reading an export of a module in a template binding can read a signal, statically, like the members of
 * a component (see {@link extractComponentMembers}): the export is
 * - a module signal: a variable initialised through a signal function, typed as a signal, or initialised with another
 *   module signal (`export const total = count`), re-exports followed;
 * - a function reading a module signal: a function declaration, or a variable initialised with an arrow function or a
 *   function expression, whose body calls one.
 *
 * Any other export (a constant, a class, an enum, a type, a function reading no signal) is not reactive: a binding
 * reading it is evaluated once.
 *
 * @param modulePath - Path of the file of the module.
 * @param exportName - The name of the export, `'default'` for the default one.
 * @param compilerOptions - Project compiler options, driving how the modules the export is read through are resolved.
 * @param registry - The compiler extensions of the project, which declare the signals of the other packages.
 * @returns `true` if the export can read a signal.
 */
export function isReactiveExport(modulePath: string, exportName: string, compilerOptions = DEFAULT_COMPILER_OPTIONS, registry?: ExtensionRegistry): boolean {
  const context = createContext(compilerOptions, registry);
  const variable = resolveModuleExport(modulePath, exportName, VARIABLE_FINDER, context);
  if (variable) {
    const { initializer } = variable.declaration;
    // export const total = () => count() * 2;
    if (initializer && (isArrowFunction(initializer) || isFunctionExpression(initializer))) {
      return collectMemberReads(initializer.body, variable.sourceFile, false, context).readsModuleSignal;
    }

    return isSignalVariable(variable, context, new Set());
  }

  // export function total() { return count() * 2; }
  const moduleFunction = resolveModuleExport(modulePath, exportName, FUNCTION_FINDER, context);
  return !!moduleFunction?.declaration.body && collectMemberReads(moduleFunction.declaration.body, moduleFunction.sourceFile, false, context).readsModuleSignal;
}

/**
 * Tells whether an expression refers to a signal declared at the level of a module, as a store does.
 *
 * @param expression - The expression: a name (`count`) or a member of a namespace import (`store.count`).
 * @param sourceFile - The file of the expression.
 * @param compilerOptions - Project compiler options, driving how the modules are resolved.
 * @param registry - The compiler extensions of the project, which declare the signals of the other packages.
 * @returns `true` for a signal of a module.
 */
export function isModuleSignal(expression: Expression, sourceFile: SourceFile, compilerOptions = DEFAULT_COMPILER_OPTIONS, registry?: ExtensionRegistry): boolean {
  return isSignalReference(sourceFile, expression, createContext(compilerOptions, registry), new Set());
}

/**
 * Tells whether a body reads a signal declared at the level of a module, by itself or through a function it calls.
 *
 * @param body - The body.
 * @param sourceFile - The file of the body.
 * @param compilerOptions - Project compiler options, driving how the modules are resolved.
 * @param registry - The compiler extensions of the project, which declare the signals of the other packages.
 * @returns `true` when it reads one.
 */
export function readsModuleSignal(body: Node, sourceFile: SourceFile, compilerOptions = DEFAULT_COMPILER_OPTIONS, registry?: ExtensionRegistry): boolean {
  const context = createContext(compilerOptions, registry);
  return collectMemberReads(body, sourceFile, false, context).readsModuleSignal || callsSignalReader(body, sourceFile, context);
}

/**
 * Tells whether a node, or a node it holds, calls a function of the application whose body reads a signal declared at
 * the level of a module.
 *
 * @param node - The node.
 * @param sourceFile - The file of the node.
 * @param context - State of the current resolution.
 * @returns `true` when one of the calls reads one.
 */
function callsSignalReader(node: Node, sourceFile: SourceFile, context: SignalResolutionContext): boolean {
  if (isCallExpression(node) && isIdentifier(node.expression)) {
    const called = resolveReference(sourceFile, node.expression, FUNCTION_FINDER, context, new Set());
    if (called?.declaration.body && collectMemberReads(called.declaration.body, called.sourceFile, false, context).readsModuleSignal) {
      return true;
    }
  }

  return !!forEachChild(node, child => callsSignalReader(child, sourceFile, context) || undefined);
}

/**
 * Clears the cache of the parsed ancestor files, e.g. on dev server shutdown.
 */
export function clearComponentMembersCache(): void {
  clearSourceFileCache();
}