import type { ExtensionRegistry } from '../../extension/registry/extension-registry.model.js';
import type { ASTNode } from '../../parser/types/ast.type.js';
import { ASTNodeType } from '../../parser/types/node.enum.js';
import { ComponentOrDirectiveMetadata } from '../../types/component-or-directive-metadata.type.js';
import type { SymbolImport } from '../../types/symbol-import.type.js';
import { catchErrorWithPrefix, formatErrorWithPrefix } from '../../utils/catch-error-generation/catch-error-generation.utils.js';
import { TypeCheckContext } from '../models/context/context.js';
import { typeCheckClient } from '../states/type-check-client/type-check-client.state.js';
import { typeCheckAwait } from '../states/type-check-await/type-check-await.state.js';
import { typeCheckDefer } from '../states/type-check-defer/type-check-defer.state.js';
import { declareFailedContentTemplates, typeCheckElement, typeCheckElementContent } from '../states/type-check-element/type-check-element.state.js';
import { typeCheckFor } from '../states/type-check-for/type-check-for.state.js';
import { typeCheckHydrate } from '../states/type-check-hydrate/type-check-hydrate.state.js';
import { typeCheckIf } from '../states/type-check-if/type-check-if.state.js';
import { typeCheckImport } from '../states/type-check-import/type-check-import.state.js';
import { typeCheckLet } from '../states/type-check-let/type-check-let.state.js';
import { typeCheckRender } from '../states/type-check-render/type-check-render.state.js';
import { typeCheckSwitch } from '../states/type-check-switch/type-check-switch.state.js';
import { typeCheckTemplate } from '../states/type-check-template/type-check-template.state.js';
import { typeCheckTextAndInterpolation } from '../states/type-check-text-and-interpolation/type-check-text-and-interpolation.state.js';
import { typeCheckTry } from '../states/type-check-try/type-check-try.state.js';
import type { LineMapping } from '../types/line-mapping.type.js';
import type { Line } from '../types/line.type.js';
import type { TypeCheckResult } from '../types/type-checker-result.type.js';
import type { TypeCheckerStates } from '../types/type-checker-states.type.js';
import type { TypeCheckTolerantResult } from '../types/type-checker-tolerant-result.type.js';
import { hoistImportTypes } from '../utils/import-hoisting/import-hoisting.utils.js';
import { indentLines, plain } from '../utils/line-builder/line-builder.utils.js';
import { typeCheckScope } from '../utils/scope/scope.utils.js';
import { checkNesting } from '../utils/nesting/nesting.utils.js';
import { checkServerBlocks } from '../utils/server-blocks/server-blocks.utils.js';
import { getContentFunction, getTemplateHelpers } from '../utils/template-types/template-types.utils.js';
import { checkTriggerTargets } from '../utils/trigger-targets/trigger-targets.utils.js';
import { checkVariableOrder } from '../utils/variable-order/variable-order.utils.js';

/**
 * Generates a single, flat TypeScript function body ("shim") from a
 * template AST, meant only to be fed to the TS compiler / LanguageService
 * for diagnostics — it is never executed and never emitted as real output.
 *
 * This deliberately does NOT mirror the JS code generator's structure:
 *
 * - No variable is declared per HTML element. Element identifiers exist in
 *   the JS output purely so runtime code can create/reference the actual
 *   DOM node; an expression only references the elements an element ref
 *   names (`#name`), which are declared at the start of the block
 *   of their scope, typed with the type of the element. A template
 *   (`<template name(…)>`) is declared there too, its content is an arrow
 *   function taking its parameters, and a `@render` calls it. A `@let` is
 *   declared there too, typed with the constant its value is checked in.
 *   The variables of the template (the ones of a `@for`, the `@let`, the
 *   parameters of a template) are typed with the types of their values, as
 *   the expressions read them: a call of one whose value is not a function is
 *   an error, described by `describeVariableCall`.
 * - No control-flow block gets its own function. In the JS output, each
 *   `@if`/`@for`/`@switch` becomes a separate function because it needs
 *   its own runtime closure over the `Context` chain. The type checker has
 *   no runtime at all, so real, nested TypeScript blocks — `if`, `for`,
 *   `switch` — give correct scoping and (as a bonus) real control-flow
 *   narrowing, for free, with no synthetic machinery.
 *
 * Every AST node turns directly into TypeScript lines, recursively, inside
 * one single `typeCheck()` function.
 */
export class TypeChecker {
  /**
   * Shared mutable state threaded through all state functions during a single `generate()` call.
   */
  private readonly _context = new TypeCheckContext();
  /**
   * Maps each `ASTNodeType` to the state function responsible for emitting its type-check lines.
   */
  private readonly _states: TypeCheckerStates = {
    [ASTNodeType.Text]: typeCheckTextAndInterpolation,
    [ASTNodeType.Interpolation]: typeCheckTextAndInterpolation,
    [ASTNodeType.Element]: typeCheckElement,
    [ASTNodeType.If]: typeCheckIf,
    [ASTNodeType.For]: typeCheckFor,
    [ASTNodeType.Switch]: typeCheckSwitch,
    [ASTNodeType.Hydrate]: typeCheckHydrate,
    [ASTNodeType.Client]: typeCheckClient,
    [ASTNodeType.Try]: typeCheckTry,
    [ASTNodeType.Defer]: typeCheckDefer,
    [ASTNodeType.Await]: typeCheckAwait,
    [ASTNodeType.Import]: typeCheckImport,
    [ASTNodeType.Template]: typeCheckTemplate,
    [ASTNodeType.Render]: typeCheckRender,
    [ASTNodeType.Let]: typeCheckLet
  };
  /**
   * The errors of the nodes that failed type-checking during a `generateTolerant()` call; `undefined` while a node
   * failing must stop the type-check, i.e. during a `generate()` call.
   */
  private _errors: Error[] | undefined;

  /**
   * @param _input - Raw template source string, used only to slice diagnostic spans into error messages.
   * @param _ast   - Parsed AST produced by the `Parser` for this template.
   * @param _registry - The extensions, whose nodes are type-checked by the functions they give. Without one the template
   *   is checked as it always was.
   */
  constructor(
    private _input: string,
    private _ast: ASTNode[],
    private _registry?: ExtensionRegistry
  ) { }

  /**
   * Generates the full `function typeCheck() { ... }` shim body for the
   * component's template.
   *
   * `$event` is not declared at the top of the shim: every event binding passing it
   * to its handler gets its own block declaring it, as `CustomEvent<payload type>` for a component or directive
   * `@Event` carrying a payload, and through the event map of the element for a native event, e.g.
   * the type `HTMLElementEventMap` or, inside an `<svg>`, `SVGElementEventMap` declares for its name, `Event` for a name
   * the map doesn't declare, whose check is a warning (see `findEventCheck`).
   *
   * @param metadatas - Metadata of the components and directives imported in the template, used to check the elements and directives using their selectors.
   * @param shadowingMembers - Class members named like a global identifier, read from the component instead of the global scope.
   * @param customElements - Patterns of the tag names of the custom elements of other libraries, checked like native elements.
   * @param symbols - The symbols the template imports from modules, which its expressions and type arguments read.
   * @param reactiveMembers - Class members that can read a signal, which the conditions of an `@if` narrow (see `narrowSignals`).
   * @param ssr - Whether the server renders the template: `true` rejects the HTML the browser moves (see `checkNesting`), `false` the `@hydrate` and `@client` blocks; `undefined` when it is not known, or the component of the template renders only in the browser, and both pass.
   * @param strictEvents - Whether the names of the events the elements do not declare are checked, warning about them (see `findEventCheck`).
   * @param rejectUnsafeBindings - Whether binding a value to an attribute the browser runs, or lifting a restriction (`on*`, `srcdoc`, `sandbox`…) is an error (see `SecurityOptions`).
   * @returns The text of the shim, together with the table mapping its lines to the spans of the template they come from.
   * @throws If the template fails type-checking, e.g. it uses a selector not imported in it, with the error message prefixed by `[TypeChecker]` and, when the error carries its span, the slice of the template it refers to.
   */
  public async generate(metadatas: ComponentOrDirectiveMetadata[], shadowingMembers: readonly string[] = [], customElements: readonly string[] = [], symbols: readonly SymbolImport[] = [], reactiveMembers: readonly string[] = [], ssr?: boolean, strictEvents = true, rejectUnsafeBindings = true): Promise<TypeCheckResult> {
    try {
      return this._generate(metadatas, shadowingMembers, customElements, symbols, reactiveMembers, ssr, strictEvents, rejectUnsafeBindings);
    } catch (err) {
      throw catchErrorWithPrefix('TypeChecker', this._input, err);
    }
  }

  /**
   * Generates the shim like {@link generate}, but a node failing type-checking does not stop it: the error is
   * collected and the shim leaves out the node, so that the other nodes are checked too, e.g. to report every
   * use of a selector that is not imported. The children of an element failing are checked anyway.
   *
   * @param metadatas - Metadata of the components and directives imported in the template, used to check the elements and directives using their selectors.
   * @param shadowingMembers - Class members named like a global identifier, read from the component instead of the global scope.
   * @param customElements - Patterns of the tag names of the custom elements of other libraries, checked like native elements.
   * @param symbols - The symbols the template imports from modules, which its expressions and type arguments read.
   * @param reactiveMembers - Class members that can read a signal, which the conditions of an `@if` narrow (see `narrowSignals`).
   * @param ssr - Whether the server renders the template: `true` rejects the HTML the browser moves (see `checkNesting`), `false` the `@hydrate` and `@client` blocks; `undefined` when it is not known, or the component of the template renders only in the browser, and both pass.
   * @param strictEvents - Whether the names of the events the elements do not declare are checked, warning about them (see `findEventCheck`).
   * @param rejectUnsafeBindings - Whether binding a value to an attribute the browser runs, or lifting a restriction (`on*`, `srcdoc`, `sandbox`…) is an error (see `SecurityOptions`).
   * @returns The text of the shim and its mapping table, together with the errors of the nodes that failed, formatted like the ones thrown by {@link generate}.
   * @throws If a node has no transition function, with the error message prefixed by `[TypeChecker]`.
   */
  public async generateTolerant(metadatas: ComponentOrDirectiveMetadata[], shadowingMembers: readonly string[] = [], customElements: readonly string[] = [], symbols: readonly SymbolImport[] = [], reactiveMembers: readonly string[] = [], ssr?: boolean, strictEvents = true, rejectUnsafeBindings = true): Promise<TypeCheckTolerantResult> {
    const errors = new Array<Error>();
    this._errors = errors;
    try {
      return { ...this._generate(metadatas, shadowingMembers, customElements, symbols, reactiveMembers, ssr, strictEvents, rejectUnsafeBindings), errors };
    } catch (err) {
      throw catchErrorWithPrefix('TypeChecker', this._input, err);
    } finally {
      this._errors = undefined;
    }
  }

  /**
   * Generates the shim, stopping at the first node failing unless the errors are being collected.
   *
   * @param metadatas - Metadata of the components and directives imported in the template.
   * @param shadowingMembers - Class members named like a global identifier.
   * @param customElements - Patterns of the tag names of the custom elements of other libraries.
   * @param symbols - The symbols the template imports from modules.
   * @param reactiveMembers - Class members that can read a signal.
   * @param ssr - Whether the project renders on the server, `undefined` when it is not known.
   * @param strictEvents - Whether the names of the events the elements do not declare are checked.
   * @param rejectUnsafeBindings - Whether binding a value to an attribute the browser runs is an error.
   * @returns The text of the shim, together with the table mapping its lines to the spans of the template they come from.
   * @throws The error of the first node failing, when the errors are not being collected.
   */
  private _generate(metadatas: ComponentOrDirectiveMetadata[], shadowingMembers: readonly string[], customElements: readonly string[], symbols: readonly SymbolImport[], reactiveMembers: readonly string[], ssr: boolean | undefined, strictEvents: boolean, rejectUnsafeBindings: boolean): TypeCheckResult {
    if (this._registry) {
      this._context.registry = this._registry;
    }

    this._context.addImport(...metadatas);
    this._context.importNodes = this._ast.filter(node => node.type === ASTNodeType.Import);
    this._context.addSymbolImport(...symbols);
    for (let i = 0; i < shadowingMembers.length; i++) {
      this._context.addShadowingMember(shadowingMembers[i]);
    }
    this._context.addCustomElementPatterns(...customElements);
    this._context.strictEvents = strictEvents;
    this._context.rejectUnsafeBindings = rejectUnsafeBindings;
    for (let i = 0; i < reactiveMembers.length; i++) {
      this._context.addSignalClassField(reactiveMembers[i]);
    }

    this._report(checkVariableOrder(this._ast, this._registry));
    this._report(checkTriggerTargets(this._ast, this._registry));
    if (ssr === false) {
      this._report(checkServerBlocks(this._ast, this._registry));
    } else if (ssr) {
      this._report(checkNesting(this._ast, this._registry));
    }

    const imports = this._context.importNodes.flatMap(node => this._processNode(node, this._context));
    const { declarations, lines: body } = typeCheckScope(this._ast.filter(node => node.type !== ASTNodeType.Import), this._context, this._processNode);
    const prelude = this._context.usesTemplateHelpers ? imports.concat(getTemplateHelpers()) : imports;
    const lines = hoistImportTypes(prelude.concat(plain('function typeCheck() {'), indentLines(declarations.concat(body)), plain('}')));

    const result: TypeCheckResult = {
      text: lines.map(line => line.text).join('\n'),
      mappingTable: this.buildMappingTable(lines)
    };
    const { variableCalls, eventChecks, exhaustiveSwitches, directiveArguments, renderedValues } = this._context;
    if (variableCalls?.length) {
      result.variableCalls = variableCalls;
    }

    if (eventChecks?.length) {
      result.eventChecks = eventChecks;
    }

    if (exhaustiveSwitches?.length) {
      result.exhaustiveSwitches = exhaustiveSwitches;
    }

    if (directiveArguments?.length) {
      result.directiveArguments = directiveArguments;
    }

    if (renderedValues) {
      result.renderedValues = renderedValues;
    }

    return result;
  }

  /**
   * Reports the errors of a check of the whole template.
   *
   * @param errors - The errors, if any.
   * @throws The first one, when the errors are not being collected.
   */
  private _report(errors: Error[] | undefined): void {
    if (errors?.length) {
      if (!this._errors) {
        throw errors[0];
      }

      for (let i = 0; i < errors.length; i++) {
        this._errors.push(formatErrorWithPrefix('TypeChecker', this._input, errors[i]));
      }
    }
  }

  /**
   * Builds a mapping table that correlates each line of the shim, as TypeScript counts them, to its original source span.
   *
   * A generated line holds a line break when it copies an expression or a type written on several lines of the template
   * (or of the component, a `transform` parameter), or a character TypeScript reads as one (`U+2028` in a string): it is
   * several lines of the shim, each one getting the mappings of its part (see {@link splitMappings}), and the lines after
   * it are counted from the last one, so that a diagnostic is reported at the span it comes from.
   *
   * @param lines - Array of lines generated for the type-checking shim.
   * @returns A mapping table correlating the lines of the shim to their original source spans.
   */
  private buildMappingTable(lines: Line[]): TypeCheckResult['mappingTable'] {
    const table = new Map<number, readonly LineMapping[]>();
    let line = 0;
    for (let i = 0; i < lines.length; i++) {
      const { text, mappings } = lines[i];
      const starts = findLineStarts(text);
      if (mappings) {
        if (starts.length === 1) {
          table.set(line, mappings);
        } else {
          splitMappings(table, line, mappings, starts, text.length);
        }
      }

      line += starts.length;
    }

    return table;
  }

  /**
   * Dispatches a single AST node to its state function, passing itself
   * back down as `processNode` so state functions can recurse into their
   * own children inline.
   *
   * While the errors are being collected, a node failing is recorded and generates no lines, but for the
   * content of an element, checked as it would be had the element passed (see `typeCheckElementContent`; the parameters
   * expected of the templates it passes to its component taken as `any[]`), and for the function of a template, declared
   * taking any arguments: its scope declares the template at its start from the function (see `declareTemplate`).
   */
  private _processNode = (node: ASTNode, context: TypeCheckContext): Line[] => {
    const state = node.type === ASTNodeType.Extension ? context.registry.getTypeChecker(node) : this._states[node.type];

    if (!state) {
      throw new Error(`No transition function for ASTNode of type ${ASTNodeType[node.type]}`, { cause: node.span })
    }

    if (!this._errors) {
      return state(node as never, this._processNode, context);
    }

    try {
      return state(node as never, this._processNode, context);
    } catch (err) {
      this._errors.push(formatErrorWithPrefix('TypeChecker', this._input, err));
      // The state of an element fails on its own bindings before it reaches its content, which has not been checked
      switch (node.type) {
        case ASTNodeType.Element:
          return [...declareFailedContentTemplates(node, context), ...typeCheckElementContent(node, this._processNode, context)];

        case ASTNodeType.Template:
          return [plain(`const ${getContentFunction(node)} = (..._params: any[]): void => {};`)];

        default:
          return [];
      }
    }
  };
}

/**
 * Finds where the lines of a generated line start, as TypeScript breaks lines: at a line feed, a carriage return (one
 * break with a line feed after it), `U+2028` and `U+2029`.
 *
 * @param text - The text of the generated line.
 * @returns The offsets the lines start at, `[0]` for a text without line break.
 */
function findLineStarts(text: string): number[] {
  const starts = [0];
  for (let i = 0; i < text.length; i++) {
    switch (text.charCodeAt(i)) {
      case 0x0D:
        if (text.charCodeAt(i + 1) === 0x0A) {
          i++;
        }

        starts.push(i + 1);
        break;

      case 0x0A:
      case 0x2028:
      case 0x2029:
        starts.push(i + 1);
    }
  }

  return starts;
}

/**
 * Maps each line of a generated line holding line breaks: a mapping is given to the lines it covers, its columns made
 * relative to each of them, and, when it copies the template one to one, its span narrowed to the part on that line. A
 * line no mapping covers gets no entry.
 *
 * @param table - The mapping table.
 * @param first - The index of the first line in the shim.
 * @param mappings - The mappings of the generated line.
 * @param starts - The offsets its lines start at.
 * @param length - The length of its text.
 */
function splitMappings(table: Map<number, readonly LineMapping[]>, first: number, mappings: readonly LineMapping[], starts: readonly number[], length: number): void {
  for (let k = 0; k < mappings.length; k++) {
    const { columnStart, columnEnd, original } = mappings[k];
    const verbatim = columnEnd - columnStart === original.end - original.start;
    for (let j = 0; j < starts.length; j++) {
      const start = starts[j];
      const from = Math.max(columnStart, start);
      const to = Math.min(columnEnd, j + 1 < starts.length ? starts[j + 1] : length);
      if (from < to) {
        const part: LineMapping = {
          columnStart: from - start,
          columnEnd: to - start,
          original: verbatim ? { start: original.start + from - columnStart, end: original.start + to - columnStart } : original
        };
        if (to < columnEnd) {
          part.continues = true;
        }

        const parts = table.get(first + j) as LineMapping[] | undefined;
        parts ? parts.push(part) : table.set(first + j, [part]);
      }
    }
  }
}
