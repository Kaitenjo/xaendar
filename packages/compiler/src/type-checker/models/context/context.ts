import { CompilerContext } from '../../../models/compiler-context/compiler-context.model';
import type { ImportNode } from '../../../parser/types/nodes/import-node.type';
import type { ImportSpecifier } from '../../../parser/types/nodes/import-specifier.type';
import { ComponentMetadata } from '../../../types/component-metadata.type';
import { ComponentOrDirectiveMetadata } from '../../../types/component-or-directive-metadata.type';
import { DirectiveMetadata } from '../../../types/directive-metadata.type';
import type { ElementNamespace } from '../../../types/element-namespace.type';
import type { Span } from '../../../types/span.type';
import type { SymbolImport } from '../../../types/symbol-import.type';
import type { DirectiveArgumentCheck } from '../../types/directive-argument-check.type';
import type { ElementEventMap } from '../../types/element-event-map.type';
import type { EventCheck } from '../../types/event-check.type';
import type { NarrowedSignal } from '../../types/narrowed-signal.type';
import type { RenderedValue } from '../../types/rendered-value.type';
import type { VariableCall } from '../../types/variable-call.type';
import { getEventMap } from '../../utils/namespace-types/namespace-types.utils';

/**
 * Type checker context that manages imported component and directive metadata
 * for the compilation process. Extends the base CompilerContext to provide
 * import-specific functionality.
 */
export class TypeCheckContext extends CompilerContext {
  /**
   * Parent context representing the enclosing scope.
   */
  protected declare parent: TypeCheckContext | undefined;
  /**
   * Array of component and directive imports to be tracked during type checking.
   * Stores metadata extracted from @WebComponent and @Directive decorators.
   */
  private readonly _imports = new Array<ComponentOrDirectiveMetadata>;
  /**
   * The symbols the template imports from modules, which are neither components nor directives.
   */
  private readonly _symbols = new Array<SymbolImport>();
  /**
   * The positions of the elements whose generic component is instantiated in the scope of the element ref naming
   * them, which is typed with the instantiation: kept by the outermost scope, for the whole template.
   */
  private readonly _instantiations = new Set<number>();

  /**
   * The positions of the templates passed as content to a component reading them, whose expected parameters are
   * declared (see {@link addExpectedParameters}): only the outermost scope fills it.
   */
  private readonly _expectedParameters = new Set<number>();
  /**
   * The positions of the templates passed as content to a component, whose static attributes it reads (see
   * {@link addContentTemplate}): only the outermost scope fills it.
   */
  private readonly _contentTemplates = new Set<number>();
  /**
   * Signals the conditions of an `@if` chain of this scope call, mapped to the constant holding their value (see
   * {@link addNarrowedSignal}).
   */
  private readonly _narrowedSignals = new Map<string, NarrowedSignal>();
  /**
   * The calls of the variables of the template its expressions make (see {@link recordVariableCall}): kept by the
   * outermost scope, for the whole template, `null` while there is none.
   */
  private _variableCalls: VariableCall[] | null = null;
  /**
   * The checks of the names of the events the elements do not declare (see {@link recordEventCheck}): kept by the
   * outermost scope, for the whole template, `null` while there is none.
   */
  private _eventChecks: EventCheck[] | null = null;
  /**
   * The spans of the `@default never;` of the template (see {@link recordExhaustiveSwitch}): kept by the outermost scope,
   * for the whole template, `null` while there is none.
   */
  private _exhaustiveSwitches: Span[] | null = null;
  /**
   * The arguments of the directives the compiler extensions know (see {@link recordDirectiveArguments}): kept by the outermost
   * scope, for the whole template, `null` while there is none.
   */
  private _directiveArguments: DirectiveArgumentCheck[] | null = null;
  /**
   * The expressions whose values TypeScript accepts whatever they are (see {@link recordRenderedValue}): kept by the outermost scope, for
   * the whole template, `null` while there is none.
   */
  private _renderedValues: RenderedValue[] | null = null;
  /**
   * The `@import` statements of the template: kept by the outermost scope.
   */
  private _importNodes: readonly ImportNode[] = [];
  /**
   * Whether the names of the events the elements do not declare are checked, warning about them: kept by the
   * outermost scope, for the whole template.
   */
  private _strictEvents = true;
  /**
   * Whether binding a value to an attribute the browser runs, or lifting a restriction (`on*`, `srcdoc`, `sandbox`…) is an error: kept by the outermost scope,
   * for the whole template.
   */
  private _rejectUnsafeBindings = true;
  /**
   * Whether the type-check code reads the declarations of the template helpers, as the one of a template does: kept by
   * the outermost scope, for the whole template.
   */
  private _usesTemplateHelpers = false;

  /**
   * Tells whether the type-check code of any of the scopes of the template reads the declarations of the template
   * helpers (see {@link recordTemplateHelpers}).
   *
   * @returns `true` if the helpers are read, `false` otherwise.
   */
  public get usesTemplateHelpers(): boolean {
    return this.parent ? this.parent.usesTemplateHelpers : this._usesTemplateHelpers;
  }

  /**
   * The calls of the variables of the template its expressions make (see {@link recordVariableCall}), read from the
   * outermost scope.
   *
   * @returns The calls, `undefined` when the template makes none.
   */
  public get variableCalls(): readonly VariableCall[] | undefined {
    return this.parent ? this.parent.variableCalls : this._variableCalls ?? undefined;
  }

  /**
   * The checks of the names of the events the elements do not declare (see {@link recordEventCheck}), read from the
   * outermost scope.
   *
   * @returns The checks, `undefined` when the template binds no such event.
   */
  public get eventChecks(): readonly EventCheck[] | undefined {
    return this.parent ? this.parent.eventChecks : this._eventChecks ?? undefined;
  }

  /**
   * The spans of the `@default never;` of the template (see {@link recordExhaustiveSwitch}), read from the outermost
   * scope.
   *
   * @returns The spans, `undefined` when the template declares none.
   */
  public get exhaustiveSwitches(): readonly Span[] | undefined {
    return this.parent ? this.parent.exhaustiveSwitches : this._exhaustiveSwitches ?? undefined;
  }

  /**
   * The arguments of the directives the compiler extensions know (see {@link recordDirectiveArguments}), read from the
   * outermost scope.
   *
   * @returns The arguments, `undefined` when the template writes none.
   */
  public get directiveArguments(): readonly DirectiveArgumentCheck[] | undefined {
    return this.parent ? this.parent.directiveArguments : this._directiveArguments ?? undefined;
  }

  /**
   * The expressions whose values TypeScript accepts whatever they are (see {@link recordRenderedValue}), read from the outermost scope.
   *
   * @returns The expressions, `undefined` when the template has none.
   */
  public get renderedValues(): readonly RenderedValue[] | undefined {
    return this.parent ? this.parent.renderedValues : this._renderedValues ?? undefined;
  }

  /**
   * The `@import` statements of the template, read from the outermost scope.
   *
   * @returns The nodes.
   */
  public get importNodes(): readonly ImportNode[] {
    return this.parent ? this.parent.importNodes : this._importNodes;
  }

  /**
   * Sets the `@import` statements of the template, on the outermost scope, which the others read.
   *
   * @param value - The nodes.
   */
  public set importNodes(value: readonly ImportNode[]) {
    this._importNodes = value;
  }

  /**
   * Whether the names of the events the elements do not declare are checked, warning about them, read from the
   * outermost scope.
   *
   * @returns `true` unless the `strictEvents` option is `false`.
   */
  public get strictEvents(): boolean {
    return this.parent ? this.parent.strictEvents : this._strictEvents;
  }

  /**
   * Sets whether the names of the events the elements do not declare are checked: set on the outermost scope, which
   * the others read.
   *
   * @param value - `false` to leave them unchecked.
   */
  public set strictEvents(value: boolean) {
    this._strictEvents = value;
  }

  /**
   * Whether binding a value to an attribute the browser runs, or lifting a restriction (`on*`, `srcdoc`, `sandbox`…) is an error, read from the outermost
   * scope.
   *
   * @returns `true` unless the `rejectUnsafeBindings` option of `security` is `false`.
   */
  public get rejectUnsafeBindings(): boolean {
    return this.parent ? this.parent.rejectUnsafeBindings : this._rejectUnsafeBindings;
  }

  /**
   * Sets whether binding a value to an attribute the browser runs is an error: set on the outermost scope, which the
   * others read.
   *
   * @param value - `false` to allow these bindings.
   */
  public set rejectUnsafeBindings(value: boolean) {
    this._rejectUnsafeBindings = value;
  }

  /**
   * Returns the event map of the elements declared in this scope: the one of their namespace (see `namespace`).
   *
   * @returns The event map, `HTMLElementEventMap` for the HTML namespace.
   */
  public get eventMap(): ElementEventMap {
    return getEventMap(this.namespace);
  }

  /**
   * Creates a new type checker scope.
   *
   * @param parent - Optional enclosing scope; its imports are visible from this scope.
   * @param namespace - The namespace the elements declared in this scope are created in, when it differs from the one
   *   of the enclosing scope, i.e. for the children of an `<svg>`, a `<math>` or a `<foreignObject>` element.
   */
  constructor(parent?: TypeCheckContext, namespace?: ElementNamespace) {
    super(parent, namespace);
  }
  
  /**
   * Adds a new component or directive import to the type checker context.
   *
   * @param value - The component or directive import metadata to be added
   */
  public addImport(...value: ComponentOrDirectiveMetadata[]): void {
    this._imports.push(...value);
  }

  /**
   * Registers a template declared in this scope (see {@link CompilerContext.addTemplate}), recording in the outermost
   * scope that the type-check code reads the template helpers.
   *
   * @param name - The name of the template.
   * @param namespace - The namespace the content of the template is created in.
   */
  public override addTemplate(name: string, namespace: ElementNamespace): void {
    super.addTemplate(name, namespace);
    this.recordTemplateHelpers();
  }

  /**
   * Records in the outermost scope the call of a variable of the template in an expression (`row()`): when TypeScript
   * rejects it, the error tells the variable is not a signal (see `describeVariableCall`).
   *
   * @param call - The variable called and the span of its name.
   */
  public recordVariableCall(call: VariableCall): void {
    if (this.parent) {
      this.parent.recordVariableCall(call);
    } else {
      this._variableCalls ? this._variableCalls.push(call) : this._variableCalls = [call];
    }
  }

  /**
   * Records in the outermost scope the check of the name of an event binding the element does not declare: when
   * TypeScript rejects it, the error is a warning (see `findEventCheck`).
   *
   * @param check - The spans of the binding and of its name, and the message of the warning.
   */
  public recordEventCheck(check: EventCheck): void {
    if (this.parent) {
      this.parent.recordEventCheck(check);
    } else {
      this._eventChecks ? this._eventChecks.push(check) : this._eventChecks = [check];
    }
  }

  /**
   * Records in the outermost scope the `@default never;` of a `@switch`: the error TypeScript reports on it names the
   * values no `@case` covers (see `describeExhaustiveSwitch`).
   *
   * @param span - The span of `@default never;`.
   */
  public recordExhaustiveSwitch(span: Span): void {
    if (this.parent) {
      this.parent.recordExhaustiveSwitch(span);
    } else {
      this._exhaustiveSwitches ? this._exhaustiveSwitches.push(span) : this._exhaustiveSwitches = [span];
    }
  }

  /**
   * Records in the outermost scope the arguments of a directive the compiler extensions know, which they check once
   * TypeScript reads the type-check code (see `checkDirectiveArguments`).
   *
   * @param checks - The arguments, with what the extensions know of the directive.
   */
  public recordDirectiveArguments(checks: readonly DirectiveArgumentCheck[]): void {
    if (this.parent) {
      this.parent.recordDirectiveArguments(checks);
    } else {
      this._directiveArguments ? this._directiveArguments.push(...checks) : this._directiveArguments = [...checks];
    }
  }

  /**
   * Records in the outermost scope an expression whose value TypeScript accepts whatever it is: a text, a condition or
   * the call of a listener.
   *
   * @param value - The expression.
   */
  public recordRenderedValue(value: RenderedValue): void {
    if (this.parent) {
      this.parent.recordRenderedValue(value);
    } else {
      this._renderedValues ? this._renderedValues.push(value) : this._renderedValues = [value];
    }
  }

  /**
   * Records in the outermost scope that the type-check code reads the template helpers (see {@link usesTemplateHelpers}).
   */
  public recordTemplateHelpers(): void {
   this.parent?.recordTemplateHelpers() ?? (this._usesTemplateHelpers = true);
  }

  /**
   * Records that the type-check code instantiates the generic component of an element in the scope of the template
   * variable naming it, i.e. that the element was type-checked.
   *
   * @param position - The position of the element in the template.
   */
  public addInstantiation(position: number): void {
   this.parent?.addInstantiation(position) ?? this._instantiations.add(position);
  }

  /**
   * Records that the type-check code declares the parameters a component expects of a template passed to it as content,
   * which the template is checked against, its parameters written without a type typed with.
   *
   * @param position - The position of the template in the template of the component.
   */
  public addExpectedParameters(position: number): void {
    this.parent?.addExpectedParameters(position) ?? this._expectedParameters.add(position);
  }

  /**
   * Records that a template is passed as content to a component, the only templates whose static attributes are read.
   *
   * @param position - The position of the template in the template of the component.
   */
  public addContentTemplate(position: number): void {
    this.parent?.addContentTemplate(position) ?? this._contentTemplates.add(position);
  }

  /**
   * Tells whether a template is passed as content to a component (see {@link addContentTemplate}).
   *
   * @param position - The position of the template in the template of the component.
   * @returns `true` if it is, `false` otherwise.
   */
  public isContentTemplate(position: number): boolean {
    return this.parent?.isContentTemplate(position) ?? this._contentTemplates.has(position);
  }

  /**
   * Tells whether the type-check code declares the parameters a component expects of a template passed to it as content
   * (see {@link addExpectedParameters}).
   *
   * @param position - The position of the template in the template of the component.
   * @returns `true` if they are declared, `false` otherwise.
   */
  public hasExpectedParameters(position: number): boolean {
    return this.parent?.hasExpectedParameters(position) ?? this._expectedParameters.has(position);
  }

  /**
   * Tells whether the type-check code instantiates the generic component of an element in the scope of the template
   * variable naming it (see {@link addInstantiation}).
   *
   * @param position - The position of the element in the template.
   * @returns `true` if the instantiation is written, `false` otherwise.
   */
  public hasInstantiation(position: number): boolean {
    return this.parent?.hasInstantiation(position) ?? this._instantiations.has(position);
  }

  /**
   * Adds the symbols the template imports from modules: the expressions read them as written, since the type-check
   * code imports them under the same name, and an expression reading a reactive one reads a signal.
   *
   * @param symbols - The imported symbols.
   */
  public addSymbolImport(...symbols: readonly SymbolImport[]): void {
    for (let i = 0; i < symbols.length; i++) {
      const symbol = symbols[i];
      this._symbols.push(symbol);
      this.addImportedIdentifier(symbol.local, symbol.local, symbol.reactive ? 'signal' : 'value');
    }
  }

  /**
   * Registers a signal called by the conditions of an `@if` chain of this scope, or a resource an `@await` lists by
   * name for its content, whose value the type-check code holds in a constant: a call of the signal without arguments
   * reads it through the constant (see `narrowedSignal` of `resolveExpression`), so that TypeScript narrows its value
   * in the conditions and in the branches of the chain, or in the content of the `@await`.
   *
   * @param name - The path the signal is called by: its name, or the names up to it (`users.user`).
   * @param signal - The constant holding its value.
   */
  public addNarrowedSignal(name: string, signal: NarrowedSignal): void {
    this._narrowedSignals.set(name, signal);
  }

  /**
   * Forgets the signals of this scope whose constant is not worth declaring (see `optional` of `NarrowedSignal`): they
   * are read by calling them from then on.
   *
   * @returns The signals left, whose constants are to declare.
   */
  public takeNarrowedSignals(): NarrowedSignal[] {
    for (const [name, { optional, reads }] of this._narrowedSignals) {
      if (optional && reads < 2) {
        this._narrowedSignals.delete(name);
      }
    }

    return [...this._narrowedSignals.values()];
  }

  /**
   * Returns the constant holding the value of a signal an `@if` chain narrows (see {@link addNarrowedSignal}), looking
   * in this scope first and then in the ancestor scopes: a variable of an inner scope named like the signal, or like
   * what holds it, hides it. Each call counts as a read of the signal.
   *
   * @param name - The path the signal is called by.
   * @returns The name of the constant, `undefined` if no enclosing `@if` chain narrows the signal.
   */
  public getNarrowedSignal(name: string): string | undefined {
    if (this.declaresIdentifier(name.split('.', 1)[0])) {
      return undefined;
    }

    const signal = this._narrowedSignals.get(name);
    if (!signal) {
      return this.parent?.getNarrowedSignal(name);
    }

    signal.reads++;
    return signal.value;
  }

  /**
   * Finds the symbol an `@import` specifier imports, looking in this scope first and then in the ancestor scopes.
   *
   * @param specifier - The specifier.
   * @returns The imported symbol, `undefined` if the specifier imports a component or a directive, or could not be resolved.
   */
  public getSymbolImport(specifier: ImportSpecifier): SymbolImport | undefined {
    return this._symbols.find(({ importedSpan }) => importedSpan.start === specifier.importedSpan.start) ?? this.parent?.getSymbolImport(specifier);
  }

  /**
   * Finds the component registered for the given selector, looking in this
   * scope first and then in the ancestor scopes.
   *
   * @param tagName - The tag name to look up.
   * @returns The matching component metadata, if any.
   */
  public getImportBySelector(tagName: string): ComponentMetadata | undefined {
    return this._imports.find((importValue): importValue is ComponentMetadata => importValue.type === 'component' && importValue.selector === tagName)
      ?? this.parent?.getImportBySelector(tagName);
  }

  /**
   * Finds the directive registered for the given selector, looking in this
   * scope first and then in the ancestor scopes.
   *
   * @param selector - The directive selector to look up.
   * @returns The matching directive metadata, if any.
   */
  public getDirectiveBySelector(selector: string): DirectiveMetadata | undefined {
    return this._imports.find((importValue): importValue is DirectiveMetadata => importValue.type === 'directive' && importValue.selector === selector)
      ?? this.parent?.getDirectiveBySelector(selector);
  }
}