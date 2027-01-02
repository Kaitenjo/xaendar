import { slice } from '@xaendar/common';
import { Dictionary } from '@xaendar/types';
import globals from 'globals';
import { Expression, forEachChild, Identifier, isAsExpression, isBinaryExpression, isCallExpression, isConditionalExpression, isElementAccessExpression, isIdentifier, isNonNullExpression, isNumericLiteral, isOptionalChain, isParenthesizedExpression, isPrefixUnaryExpression, isPropertyAccessExpression, isPropertyAssignment, isShorthandPropertyAssignment, isTaggedTemplateExpression, isTypeNode, Node, SyntaxKind } from 'typescript';
import { getRuntimeHelper } from '../../../extension/utils/runtime-call/runtime-call.utils';
import type { CompilerContext } from '../../../models/compiler-context/compiler-context.model';
import { ElementNode } from '../../../parser/types/nodes/element-node.type';
import { getTemplateSpan } from '../../../parser/utils/template-span/template-span.utils';
import type { LineMapping } from '../../../type-checker/types/line-mapping.type';
import type { Span } from '../../../types/span.type';
import { forEachExpressionChild } from '../../../utils/expression-children/expression-children.utils';
import { collectReads } from '../../../utils/expression-reads/expression-reads.utils';
import { getRuntimeExpression } from '../../../utils/runtime-expression/runtime-expression.utils';
import type { EmittedNode } from '../../types/emitted-node.type';
import type { IdentifierKind } from '../../types/identifier-kind.type';
import { ResolveExpressionOptions } from '../../types/resolve-expresion-options.type';
import type { SignalPath } from '../../types/signal-path.type';
import { findRepeatedReads, getSignalPath, toSignalConstant } from '../signal-path/signal-path.utils';

/**
 * The kinds of the nodes of an expression that may run code of the application (see {@link isPlainExpression}).
 */
const RUNNING_CODE: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.PropertyAccessExpression,
  SyntaxKind.ElementAccessExpression,
  SyntaxKind.CallExpression,
  SyntaxKind.NewExpression,
  SyntaxKind.TaggedTemplateExpression,
  SyntaxKind.SpreadElement,
  SyntaxKind.SpreadAssignment
]);

/**
 * Complete set of JavaScript global identifiers up to ES2026.
 *
 * These are identifiers that TypeScript's parser classifies as
 * `SyntaxKind.Identifier` (unlike true keywords such as `typeof`,
 * `instanceof`, `true`, `false`, `null` which have their own SyntaxKind)
 * but that must never be prefixed with `this.` inside a template expression
 * because they refer to well-known globals, not to component properties.
 *
 * Organised by ECMAScript category, mirroring the MDN "Standard built-in
 * objects" reference, plus the ES2026 additions (Temporal, DisposableStack,
 * AsyncDisposableStack, SuppressedError, Math.sumPrecise surface).
 *
 * @see https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects
 */
export const GLOBAL_IDENTIFIERS = new Set([
  ...Object.keys(globals.browser),
  ...Object.keys(globals.builtin),
  ...Object.getOwnPropertyNames(Object.prototype),
]);

/**
 * The global identifiers of the browser that ECMAScript does not define (`window`, `document`, `localStorage`…): the
 * ones read through the object given as `browserGlobals` (see `ResolveExpressionOptions`).
 */
const BROWSER_GLOBAL_IDENTIFIERS: ReadonlySet<string> = new Set(Object.keys(globals.browser).filter(name => !Object.hasOwn(globals.builtin, name)));

/**
 * The globals Node declares too, whose content is the one of the browser of the user only in the browser: the storages
 * and the agent.
 */
const USER_AGENT_GLOBALS: ReadonlySet<string> = new Set(['localStorage', 'sessionStorage', 'navigator']);

/**
 * The kinds of the literals that can be written on several lines: the parts of a template literal, and a string
 * continuing on the next line after a `\`.
 */
const LINE_LITERALS: ReadonlySet<SyntaxKind> = new Set([
  SyntaxKind.StringLiteral,
  SyntaxKind.NoSubstitutionTemplateLiteral,
  SyntaxKind.TemplateHead,
  SyntaxKind.TemplateMiddle,
  SyntaxKind.TemplateTail
]);

/**
 * A line break the generated code is split on into lines.
 */
const LINE_BREAK = /[\r\n]/;

/**
 * A line terminator a `\` before it makes a line continuation of a literal.
 */
const LINE_TERMINATOR = /[\r\n\u2028\u2029]/;

/**
 * What {@link writeOnOneLine} rewrites in a literal: a `\0` before line continuations then a digit (captured), an escape
 * sequence (a line continuation among them, `\` then `\r\n` taken as one), read first so that the `\` of `\\` escapes
 * nothing after it, and a line break.
 */
const LITERAL_LINE_BREAKS = /(\\0)(?=(?:\\(?:\r\n|[\r\n\u2028\u2029]))+\d)|\\(?:\r\n|[^])|\r\n?|\n/g;

/**
 * What makes of an expression the function an extension is given instead of its value (see `ExtensionRuntimeExpression`).
 */
const DEFERRED_PREFIX = '() => ';

export const ROOT_NODE = 'root';

/**
 * Tells whether a name is a global only the browser has, one the server reads as `undefined`, or that does not hold
 * what the browser holds: not a global of ECMAScript, nor one Node has too (`console`, `fetch`, `URL`).
 *
 * @param name - The name.
 * @returns `true` when the name is such a global.
 */
export function isBrowserOnlyGlobal(name: string): boolean {
  return BROWSER_GLOBAL_IDENTIFIERS.has(name) && (!Object.hasOwn(globals.node, name) || USER_AGENT_GLOBALS.has(name));
}

/**
 * Resolves references to component properties inside a template expression.
 *
 * Identifiers that are not found in the active scope chain and are not
 * well-known globals are prefixed with `this.` so they resolve against
 * the component instance at runtime. Identifiers found in the scope chain
 * (the variables of the template, the element refs) are read from the slot the
 * compiler gave them in the runtime scope declaring them, `_read(context, depth, slot)`,
 * as the values they are: the expression reads them as written, without calling them.
 * A template is read as a value, `_templateRef(context, depth, template_row_12$template)`: the constant of the module
 * describing it (the function writing it, on the server) and the scope declaring it, `depth` scopes up.
 *
 * The result tells whether the expression reads a signal the compiler knows (a signal member, a reactive import), and
 * lists the variables of the template it reads (see `IdentifierKind`): the runtime runs a binding again when one of
 * them changes, so the generated code passes them to it.
 *
 * The original formatting of the expression — parentheses, spacing,
 * operator tokens, member access dots — is preserved verbatim by delegating
 * to `node.getText()` for any subtree that contains no resolvable identifiers.
 *
 * When a `segments` collector is given, it is filled with the mappings from the columns of the
 * resolved expression to the spans of the template they come from: one for every resolved identifier
 * (its name, e.g. `foo` in `root.foo`) and one for every piece copied verbatim. Only the expressions
 * validated together with their offset in the template (see `validateExpression`) produce mappings.
 * The resolved expression is the same whether the collector is given or not.
 *
 * @param expression - Either a raw identifier string or a validated
 *   `Expression` node produced by `validateExpression`.
 * @param generatorContext - The active template scope context.
 * @param options - The options of the resolution.
 * @param segments - Optional collector of the mappings of the resolved expression, whose columns are relative to its start.
 * @returns The resolved expression as a JavaScript string ready for codegen, whether it reads a signal, and the variables
 *   of the template it reads, if any.
 *
 * @example
 * // Simple identifier
 * resolveExpression('items', context) // → { expression: 'this.items' }
 *
 * @example
 * // Variable of the template (e.g. `$index` of the outer @for in a nested @for body)
 * resolveExpression('$index', context) // → { expression: '_read(context, 1, 8)', variables: [0] }
 *
 * @example
 * // Complex expression — formatting preserved
 * resolveExpression(node, context)
 * // typeof id !== 'boolean' || pippo instanceof HTMLElement
 * // → typeof this.id !== 'boolean' || this.pippo instanceof HTMLElement
 */
export function resolveExpression(expression: Expression, generatorContext: CompilerContext, options?: ResolveExpressionOptions, segments?: LineMapping[]): Omit<EmittedNode, 'segments'> {
  const { segments: emittedSegments, ...resolved } = emitNode(expression, expression, generatorContext, mapDefaultOptions(options));

  /*
    An expression starting with an object literal is wrapped in parentheses: where the generated code
    uses it as the body of an arrow function or as a statement, its brace would open a block instead
  */
  const wrapped = resolved.expression.startsWith('{');
  segments?.push(...shiftSegments(emittedSegments, wrapped ? 1 : 0));
  return wrapped ? { ...resolved, expression: `(${resolved.expression})` } : resolved;
}

/**
 * Moves segments to the right, e.g. those of a child node once its text follows the text emitted before it.
 *
 * @param segments - The segments to move.
 * @param columns - The number of columns to move them by.
 * @returns The moved segments.
 */
function shiftSegments(segments: LineMapping[], columns: number): LineMapping[] {
  return segments.map(({ columnStart, columnEnd, original }) => ({ columnStart: columnStart + columns, columnEnd: columnEnd + columns, original }));
}

/**
 * Maps the end of a text emitted at the start of the output onto the span of the template it comes from.
 *
 * @param text - The emitted text.
 * @param span - The span of the template, if known.
 * @param columnStart - The column of the output the mapped part of the text starts at.
 * @returns The mapping, or no mapping when the span is not known or the text is empty.
 */
function segmentOf(text: string, span: Span | undefined, columnStart = 0): LineMapping[] {
  return span && text.length ? [{ columnStart, columnEnd: text.length, original: span }] : [];
}

/**
 * Emits the resolved text for a node.
 *
 * - If the node has no resolvable identifiers in its subtree, emits
 *   `node.getText()` verbatim — preserving all original spacing,
 *   parentheses, dots, and punctuation.
 * - If the node is a resolvable Identifier, emits the resolved access
 *   expression.
 * - Otherwise recurses into children and concatenates their output.
 */

function emitNode(node: Node, parent: Node, generatorContext: CompilerContext, options: Required<ResolveExpressionOptions>): EmittedNode {
  const repeated = options.narrowsRepeatedReads
    ? findRepeatedReads(node).filter(({ head, text }) => needsResolution(head, head.parent, generatorContext, options) && !options.narrowedSignal(text))
    : [];
  if (repeated.length) {
    return emitNarrowedReads(node, parent, repeated, generatorContext, options);
  }

  const called = getCalledIdentifier(node);
  if (called && getKind(called.text, generatorContext) === 'variable') {
    options.variableCall(called);
  }

  /*
    A signal an `@if` narrows is read through the constant holding its value, which TypeScript narrows: the call is kept
    before the access it starts, so that the features of the editor still find the signal (`(root.item(), __if12_item.name)`)
  */
  const path = getSignalPath(node);
  const narrowed = path && needsResolution(path.head, path.head.parent, generatorContext, options) ? options.narrowedSignal(path.text) : undefined;
  const resolved = emitResolvedNode(node, parent, generatorContext, options);
  const emitted = narrowed ? { ...resolved, expression: narrowed, segments: segmentOf(narrowed, getTemplateSpan(node)), narrowedCalls: [resolved] } : resolved;
  const { narrowedCalls } = emitted;
  return narrowedCalls && !continuesAccess(node, parent, options) ? prependCalls(emitted, narrowedCalls, getTemplateSpan(node)) : emitted;
}

/**
 * Emits a node some operands of which call the same signals (see `findRepeatedReads`) inside a function called in place,
 * which first reads each one into a constant:
 *
 * ```ts
 * (() => {
 * // @ts-ignore
 * const __read_user = root.user();
 * return ((root.user(), __read_user) ? (root.user(), __read_user.name) : '');
 * })()
 * ```
 *
 * TypeScript follows the flow through such a function: what is known around the expression holds in it. The errors of
 * the call are told by the ones the operands keep, where what comes before them is known too (`users && users.user()`).
 *
 * @param node - The node.
 * @param parent - The parent of the node.
 * @param repeated - The signals.
 * @param generatorContext - The active template scope context.
 * @param options - The options of the resolution.
 * @returns The emitted text, with its mappings.
 */
function emitNarrowedReads(node: Node, parent: Node, repeated: readonly SignalPath[], generatorContext: CompilerContext, options: Required<ResolveExpressionOptions>): EmittedNode {
  const constants = new Map<string, string>();
  let start = '(() => {\n';
  for (let i = 0; i < repeated.length; i++) {
    const { text } = repeated[i];
    const name = toSignalConstant('__read', text);
    constants.set(text, name);
    start += `// @ts-ignore\nconst ${name} = ${writeSignalRead(repeated[i], generatorContext)};\n`;
  }

  start += 'return (';
  const emitted = emitNode(node, parent, generatorContext, { ...options, narrowedSignal: name => constants.get(name) ?? options.narrowedSignal(name) });
  const expression = `${start}${emitted.expression});\n})()`;
  return { ...emitted, expression, segments: [...shiftSegments(emitted.segments, start.length), ...segmentOf(expression, getTemplateSpan(node))] };
}

/**
 * Writes the call of a signal the type-check code keeps the value of in a constant, declared before anything is known of
 * what holds the signal. Of an object whose type is a union, only the types with the member are read: after
 * `item.kind === 'user' && item.user()`, `user` exists, and the value of a call TypeScript rejects would be `any`, whose
 * members are not checked.
 *
 * @param path - The path of the signal.
 * @param context - The scope the constant is declared in.
 * @returns The call, `root.user()` or `(root.item as Extract<typeof root.item, { user?: unknown }>).user()`.
 */
export function writeSignalRead({ head, call }: SignalPath, context: CompilerContext): string {
  const callee = call.expression;
  const options: ResolveExpressionOptions = { resolver: 'root', preserveTypeScript: true };
  if (callee === head || !isPropertyAccessExpression(callee)) {
    return resolveExpression(call, context, options).expression;
  }

  const object = resolveExpression(callee.expression, context, options).expression;
  const member = callee.name.text;
  return `(${object} as Extract<typeof ${object}, { ${member}?: unknown }>).${member}()`;
}

/**
 * Tells whether the calls of the narrowed signals a node reads are written before its parent rather than before the node:
 * a member, an element, a `!`, the parentheses and a call with its arguments follow on from the constant (`user().address.city`,
 * `isAddress(user()?.address)`). TypeScript narrows such an access only when it finds the constant itself at its start,
 * and drops in a loop the narrowing of one starting with a comma (`(root.user(), __if12_user).address`).
 *
 * In a condition, the operands of some optional chains hold their own calls instead (see {@link tellsOnlyInPlace}).
 *
 * @param node - The node.
 * @param parent - The parent of the node, the node itself when it is the whole expression.
 * @param options - The options of the resolution.
 * @returns `true` when the parent holds the calls.
 */
function continuesAccess(node: Node, parent: Node, options: Required<ResolveExpressionOptions>): boolean {
  return parent !== node
    && !options.isDiscriminant(parent)
    && !tellsOnlyInPlace(parent, options)
    && (isPropertyAccessExpression(parent) || isElementAccessExpression(parent) || isNonNullExpression(parent) || isParenthesizedExpression(parent) || isCallExpression(parent));
}

/**
 * Tells whether a node is a part, from its first `?.` on, of an optional chain that tells a condition its start is there
 * only when no comma comes before it, so that each of its operands holds its own calls
 * (`(root.text(), __if12_text)?.trim()`): a chain ending with a call, one a `??` follows (`user()?.address ?? user()?.age`),
 * and both the ones of a chain going on from another in parentheses (`(user()?.address)?.city`). Out of a condition no
 * chain does: it tells nothing, and what a condition around it tells would be dropped in a loop.
 *
 * @param node - The node.
 * @param options - The options of the resolution.
 * @returns `true` when it is.
 */
function tellsOnlyInPlace(node: Node, options: Required<ResolveExpressionOptions>): boolean {
  if (!isOptionalChain(node)) {
    return false;
  }

  let start: Node = node;
  while (isOptionalChain(start)) {
    start = start.expression;
  }

  let end: Node = node;
  let inPlace = isParenthesizedExpression(start);
  while (isParenthesizedExpression(end.parent) || (isOptionalChain(end.parent) && end.parent.expression === end)) {
    inPlace ||= isParenthesizedExpression(end) || (isCallExpression(end) && isParenthesizedExpression(end.parent));
    end = end.parent;
  }

  inPlace ||= isCallExpression(end) || (isBinaryExpression(end.parent) && end.parent.operatorToken.kind === SyntaxKind.QuestionQuestionToken && end.parent.left === end);
  return inPlace && isTested(end, options);
}

/**
 * Tells whether a node is what a condition tests, or an operand of it: the condition of an `@if`, the one of a `? :`, or
 * what is on the left of a `&&` or of a `||`, through the parentheses, the `!` and the `&&`, `||` and `??` around it.
 *
 * @param node - The node.
 * @param options - The options of the resolution, telling the condition of an `@if`.
 * @returns `true` when it is.
 */
function isTested(node: Node, options: Required<ResolveExpressionOptions>): boolean {
  const { parent } = node;
  if (options.isCondition(node) || (isConditionalExpression(parent) && parent.condition === node)) {
    return true;
  }

  if (isBinaryExpression(parent)) {
    const { kind } = parent.operatorToken;
    const choice = kind === SyntaxKind.AmpersandAmpersandToken || kind === SyntaxKind.BarBarToken;
    return (choice && parent.left === node) || ((choice || kind === SyntaxKind.QuestionQuestionToken) && isTested(parent, options));
  }

  return (isParenthesizedExpression(parent) || isPrefixUnaryExpression(parent)) && isTested(parent, options);
}

/**
 * Writes before the text emitted for a node the calls of the narrowed signals it reads through their constants:
 * `(root.user(), __if12_user.address.city)`.
 *
 * @param emitted - The text emitted for the node.
 * @param calls - The calls, in the order the node makes them.
 * @param span - The span of the node in the template, if known.
 * @returns The text, mapped as a whole onto the node too, e.g. for an error on the value narrowed.
 */
function prependCalls(emitted: EmittedNode, calls: readonly EmittedNode[], span: Span | undefined): EmittedNode {
  const segments = new Array<LineMapping>();
  let expression = '(';
  for (let i = 0; i < calls.length; i++) {
    segments.push(...shiftSegments(calls[i].segments, expression.length));
    expression += `${calls[i].expression}, `;
  }

  segments.push(...shiftSegments(emitted.segments, expression.length));
  expression += `${emitted.expression})`;
  segments.push(...segmentOf(expression, span));
  return { ...emitted, expression, segments, narrowedCalls: undefined };
}

/**
 * Returns the identifier a call calls, as `row` in `row()` or `format` in `format(value)`.
 *
 * @param node - The node of the expression.
 * @returns The called identifier, `undefined` if the node is not the call of an identifier.
 */
function getCalledIdentifier(node: Node): Identifier | undefined {
  return isCallExpression(node) && isIdentifier(node.expression) ? node.expression : undefined;
}

/**
 * Returns what an identifier of the scopes of a template holds, as {@link resolveIdentifier} reads it: the
 * unresolvable identifiers first.
 *
 * @param name - The name of the identifier.
 * @param generatorContext - The active template scope context.
 * @returns The kind, `undefined` when no scope declares the name.
 */
function getKind(name: string, generatorContext: CompilerContext): IdentifierKind | undefined {
  return generatorContext.hasUnresolvableIdentifier(name) ? generatorContext.getUnresolvableIdentifierKind(name) : generatorContext.getIdentifierKind(name);
}

/**
 * Emits the resolved text for a node, as {@link emitNode} does for a node that is not the call of a narrowed signal.
 *
 * @param node - The node to emit.
 * @param parent - The parent of the node.
 * @param generatorContext - The active template scope context.
 * @param options - The options of the resolution.
 * @returns The emitted text, with its mappings.
 */
function emitResolvedNode(node: Node, parent: Node, generatorContext: CompilerContext, options: Required<ResolveExpressionOptions>): EmittedNode {
  const span = getTemplateSpan(node);

  // The function of a module an extension calls is itself, whatever the scopes and the component name alike
  const helper = isIdentifier(node) ? getRuntimeHelper(node) : undefined;
  if (helper) {
    generatorContext.addRuntimeHelper(helper);
    return { expression: helper.name, reactive: true, segments: [] };
  }

  // A name standing for an expression of the template is that expression, in a function when its evaluation is deferred
  const held = isIdentifier(node) ? getRuntimeExpression(node) : undefined;
  if (held) {
    const segments = new Array<LineMapping>();
    const resolved = resolveExpression(held.expression, generatorContext, options, segments);
    return held.deferred
      ? { ...resolved, expression: `${DEFERRED_PREFIX}${resolved.expression}`, segments: shiftSegments(segments, DEFERRED_PREFIX.length) }
      : { ...resolved, segments };
  }

  // Leaf Identifier that needs resolution
  if (isIdentifier(node) && needsResolution(node, parent, generatorContext, options)) {
    const text = node.text;
    generatorContext.assertSingleTemplate(text, span);
    const resolved = resolveIdentifier(text, generatorContext, options);

    // A shorthand property ({ name }) keeps its name, and takes the resolved value
    const expression = isShorthandPropertyAssignment(parent) && resolved.expression !== text ? `${text}: ${resolved.expression}` : resolved.expression;
    // The name of the identifier ends the resolved access (`root.name`), unless it is read through the context
    const nameStart = expression.endsWith(text) ? expression.length - text.length : 0;
    const segments = segmentOf(expression, span, nameStart);
    /*
      The whole access is mapped onto the name too, so that what TypeScript reports on it, starting at `root`
      (`'root.maybe' is possibly 'null'`), falls on the name rather than on the whole binding: as it is not one to one, no
      offset of the template is converted through it
    */
    if (nameStart && span) {
      segments.push({ columnStart: 0, columnEnd: expression.length, original: span });
    }

    return { ...resolved, expression, segments };
  }

  /*
    The non-null assertion (`value!`) and the cast (`value as Date`) are TypeScript only: unless kept for the type-check
    code, they are dropped and the value they apply to is emitted
  */
  if (!options.preserveTypeScript && (isNonNullExpression(node) || isAsExpression(node))) {
    // `1!.toFixed()`: without parentheses, the dot would be the one of the number
    if (isNumericLiteral(node.expression) && parent && (isPropertyAccessExpression(parent) || isNonNullExpression(parent))) {
      const expression = `(${node.expression.text})`;
      return { expression, segments: segmentOf(expression, span) };
    }

    return emitNode(node.expression, node, generatorContext, options);
  }

  /*
    A literal written on several lines is written on one: the generated code is indented line by line, which would
    change the value of the literal (the server writes each statement as lines, the client each item of a constant).
    Not a string of a tagged template, which its tag reads as written, holding no line break (`validateExpression`)
  */
  if (!options.preserveTypeScript && LINE_LITERALS.has(node.kind) && !isTaggedString(node)) {
    const expression = writeOnOneLine(node.getText());
    return { expression, segments: segmentOf(expression, span) };
  }

  // No resolvable identifiers nor TypeScript syntax to drop nor literal on several lines in this subtree — emit verbatim
  if (!containsResolvableIdentifier(node, parent, generatorContext, options) && (options.preserveTypeScript || (!containsTypeScriptSyntax(node) && !containsLiteralOnLines(node)))) {
    const expression = node.getText();
    return { expression, segments: segmentOf(expression, span) };
  }

  /*
    Has resolvable identifiers — recurse into children and concatenate.
    We use the original source positions to reconstruct spacing between
    children faithfully instead of joining with a fixed separator.
  */
  const sourceText = node.getSourceFile().text;
  // Offset turning a position of the source file of the expression into an offset of the template
  const templateDelta = span && span.start - node.getStart();
  const result: EmittedNode = { expression: '', segments: [] };
  let lastEnd = node.getStart();

  // The type of a cast, kept for the type-check code, is written as is: its names are types, not members
  forEachChild(node, child => {
    appendEmitted(result, sourceText, templateDelta, lastEnd, child.getStart(), isTypeNode(child) ? emitVerbatim(child) : emitNode(child, node, generatorContext, options));
    lastEnd = child.getEnd();
  });

  // Append any trailing text after the last child (e.g. closing paren)
  appendEmitted(result, sourceText, templateDelta, lastEnd, node.getEnd());
  /*
    The whole node is mapped onto its span too, so that what TypeScript reports on it (`Object is possibly 'null'` on
    `root.user()`) falls on it rather than on the whole binding: as it is not one to one, no offset of the template is
    converted through it
  */
  result.segments.push(...segmentOf(result.expression, span));
  return result;
}

/**
 * Appends to the text emitted for a node the text copied verbatim from the source file between `start` and `end` (e.g.
 * the spacing and the punctuation between its children), followed by the text emitted for a child, if any.
 *
 * @param result - The text emitted for the node so far, with its mapping.
 * @param sourceText - The text of the source file of the expression.
 * @param templateDelta - The offset turning a position of the source file into an offset of the template, `undefined`
 *   when the expression is not mapped onto the template.
 * @param start - Where the verbatim text starts in the source file.
 * @param end - Where the verbatim text ends in the source file.
 * @param child - The text emitted for the child following it, if any.
 */
function appendEmitted(result: EmittedNode, sourceText: string, templateDelta: number | undefined, start: number, end: number, child?: EmittedNode): void {
  const verbatim = slice(sourceText, start, end);
  const verbatimSpan = templateDelta === undefined ? undefined : { start: templateDelta + start, end: templateDelta + end };
  const column = result.expression.length;
  result.segments.push(...shiftSegments(segmentOf(verbatim, verbatimSpan), column));
  if (child) {
    result.segments.push(...shiftSegments(child.segments, column + verbatim.length));
  }

  result.expression = `${result.expression}${verbatim}${child?.expression ?? ''}`;
  result.reactive = result.reactive || child?.reactive;
  if (child?.narrowedCalls) {
    result.narrowedCalls = [...result.narrowedCalls ?? [], ...child.narrowedCalls];
  }

  const variables = child?.variables;
  if (variables?.length) {
    result.variables = mergeVariables(result.variables, variables);
  }
}

/**
 * Adds the variables a part of an expression reads to the ones read before it, each one once.
 *
 * @param read - The variables read before, if any.
 * @param variables - The variables the part reads.
 * @returns The variables, the ones read before first.
 */
function mergeVariables(read: number[] | undefined, variables: readonly number[]): number[] {
  if (!read?.length) {
    return variables.slice();
  }

  for (let i = 0; i < variables.length; i++) {
    if (!read.includes(variables[i])) {
      read.push(variables[i]);
    }
  }

  return read;
}

/**
 * Emits the text of a node as written, mapped onto its span in the template.
 *
 * @param node - The node.
 * @returns The text of the node, with its mapping.
 */
function emitVerbatim(node: Node): EmittedNode {
  const expression = node.getText();
  return { expression, segments: segmentOf(expression, getTemplateSpan(node)) };
}

/**
 * Resolves an identifier of an expression: to an identifier left as written, a variable of the template scope,
 * a signal member or another member, both reached through the resolver, or a name the template imports.
 * The variables of the template shadow the members and the imported names, as the type-check code reads them.
 *
 * @param text - The name of the identifier.
 * @param generatorContext - Current render scope context.
 * @param options - The options of the resolution.
 * @returns The resolved access expression, whether it reads a signal, and the variable of the template it reads, if any.
 */
function resolveIdentifier(text: string, generatorContext: CompilerContext, options: Required<ResolveExpressionOptions>): Omit<EmittedNode, 'segments'> {
  if (generatorContext.hasUnresolvableIdentifier(text)) {
    return resolveDeclared(text, undefined, generatorContext.getUnresolvableIdentifierKind(text));
  }

  if (generatorContext.hasIdentifier(text)) {
    const kind = generatorContext.getIdentifierKind(text);
    // A template read as a value is the template together with the scope declaring it, created once per scope
    return kind === 'template'
      ? { expression: `_templateRef(context, ${generatorContext.depthOf(text)}, ${generatorContext.readIdentifier(text)})` }
      : resolveDeclared(generatorContext.readIdentifier(text), generatorContext.idOf(text), kind);
  }

  const member = options.resolver ? `${options.resolver}.${text}` : text;
  if (generatorContext.hasSignalField(text)) {
    return { expression: member, reactive: true };
  }

  const imported = generatorContext.getImportedIdentifier(text);
  if (imported) {
    imported.used = true;
    return { expression: imported.expression, reactive: imported.kind === 'signal' };
  }

  // A global of the browser reaches here only when it is read through `browserGlobals`, unless a member shadows it
  if (BROWSER_GLOBAL_IDENTIFIERS.has(text) && !generatorContext.hasShadowingMember(text)) {
    return { expression: `${options.browserGlobals}.${text}` };
  }

  return { expression: member };
}

/**
 * Resolves an identifier the scopes of the template declare, read through `expression`.
 *
 * @param expression - The expression reading it.
 * @param id - The identifier of the variable, unique in the template, `undefined` for an identifier taking no slot.
 * @param kind - What it holds.
 * @returns The access expression, whether it reads a signal, and the variable it reads, if it is one.
 */
function resolveDeclared(expression: string, id: number | undefined, kind: IdentifierKind | undefined): Omit<EmittedNode, 'segments'> {
  const resolved: Omit<EmittedNode, 'segments'> = { expression, reactive: kind === 'signal' };
  if (kind === 'variable' && id !== undefined) {
    resolved.variables = [id];
  }

  return resolved;
}

/**
 * Returns true if the subtree rooted at `node` contains at least one
 * Identifier that needs context resolution.
 *
 * Short-circuits as soon as one is found to avoid visiting the whole tree. The type of a cast is left out: its names are
 * types.
 *
 * @param node - The root of the subtree.
 * @param parent - The parent of the root.
 * @param generatorContext - The active template scope context.
 * @param options - The options of the resolution.
 * @returns Whether the subtree contains an identifier to resolve.
 */
function containsResolvableIdentifier(node: Node, parent: Node, generatorContext: CompilerContext, options: Required<ResolveExpressionOptions>): boolean {
  if (isIdentifier(node) && needsResolution(node, parent, generatorContext, options)) {
    return true;
  }

  return forEachExpressionChild(node, child => containsResolvableIdentifier(child, node, generatorContext, options)) ?? false;
}

/**
 * Returns true if the subtree rooted at `node` contains a non-null assertion (`value!`) or a cast (`value as Date`),
 * which are dropped from the emitted text.
 *
 * @param node - The root of the subtree.
 * @returns Whether the subtree contains a non-null assertion or a cast.
 */
function containsTypeScriptSyntax(node: Node): boolean {
  return isNonNullExpression(node) || isAsExpression(node) || (forEachChild(node, containsTypeScriptSyntax) ?? false);
}

/**
 * Tells whether a subtree of an expression holds a literal written on several lines (a template literal, or a string
 * continuing on the next line after a `\`), which {@link writeOnOneLine} writes on one.
 *
 * @param node - The root of the subtree.
 * @returns `true` when a literal of the subtree holds a line terminator.
 */
function containsLiteralOnLines(node: Node): boolean {
  // Most expressions are written on one line: nothing to look for
  return LINE_BREAK.test(node.getText()) && hasLiteralOnLines(node);
}

/**
 * Tells whether a subtree holds a literal written on several lines, its text being known to hold a line terminator.
 *
 * @param node - The root of the subtree.
 * @returns `true` when a literal of the subtree holds a line terminator.
 */
function hasLiteralOnLines(node: Node): boolean {
  return LINE_LITERALS.has(node.kind) ? LINE_BREAK.test(node.getText()) : (forEachChild(node, hasLiteralOnLines) ?? false);
}

/**
 * Tells whether a literal is a string of a tagged template, which its tag reads as written (`String.raw`): the head,
 * a middle or the tail of its template, or the template itself without substitutions. A template literal inside one of
 * its substitutions is not.
 *
 * @param node - The literal.
 * @returns `true` for a string of a tagged template.
 */
function isTaggedString(node: Node): boolean {
  switch (node.kind) {
    case SyntaxKind.NoSubstitutionTemplateLiteral:
      return isTaggedTemplateExpression(node.parent);

    case SyntaxKind.TemplateHead:
      return isTaggedTemplateExpression(node.parent.parent);

    case SyntaxKind.TemplateMiddle:
    case SyntaxKind.TemplateTail:
      return isTaggedTemplateExpression(node.parent.parent.parent);

    default:
      return false;
  }
}

/**
 * Writes the text of a literal on one line, with the same value: a line break of a template literal becomes `\n`,
 * as its value reads one (a `\r\n` or a `\r` too), and a line continuation (`\` before a line terminator), which adds
 * nothing to the value of a string or of a template literal, is dropped. What it separated is kept apart: a `{` after
 * it keeps the `\` (`\{`, so that a `$` before does not open a substitution), and a `\0` before it and a digit becomes
 * `\x00` (`\01` is an octal escape, which a module rejects).
 *
 * N.B. Never for the strings of a tagged template (see {@link isTaggedString}), which hold no line break
 * (`validateExpression`) and are copied as written: its tag would read other raw strings, without a line continuation
 * (`\` before `U+2028`), or with `\x00` in place of `\0`.
 *
 * @param text - The text of the literal, as written.
 * @returns The text of the literal on one line.
 */
function writeOnOneLine(text: string): string {
  return text.replace(LITERAL_LINE_BREAKS, (match: string, nul: string | undefined, offset: number) => {
    if (nul) {
      return '\\x00';
    }

    if (match[0] !== '\\') {
      return '\\n';
    }

    if (!LINE_TERMINATOR.test(match[1])) {
      return match;
    }

    return text[offset + match.length] === '{' ? '\\' : '';
  });
}

/**
 * Returns true if the identifier needs to be resolved against the context
 * or prefixed with `this.` — i.e. it is not the property-name side of a member
 * access expression, and it is not a global/builtin identifier. A local identifier
 * (class member, inherited ones included, or element ref) named like a global
 * shadows it, and so does a name the template imports: the global stays reachable as `window.name` or `globalThis.name`.
 * A global of the browser is resolved too when the options read it through `browserGlobals`, and the function of a module
 * an extension calls (see `createRuntimeCall`) always is, so that its import is recorded, and so is a name standing for
 * an expression of the template in its arguments.
 *
 * @param node - The identifier.
 * @param parent - The parent of the identifier.
 * @param generatorContext - The active template scope context.
 * @param options - The options of the resolution.
 * @returns Whether the identifier is resolved.
 */
function needsResolution(node: Identifier, parent: Node, generatorContext: CompilerContext, options: Required<ResolveExpressionOptions>): boolean {
  if (getRuntimeHelper(node) || getRuntimeExpression(node)) {
    return true;
  }

  const { text } = node;
  const isLocal = generatorContext.hasSignalField(text)
    || generatorContext.hasShadowingMember(text)
    || generatorContext.hasUnresolvableIdentifier(text)
    || generatorContext.hasIdentifier(text)
    || !!generatorContext.getImportedIdentifier(text);
  const isBrowserGlobal = !!options.browserGlobals && BROWSER_GLOBAL_IDENTIFIERS.has(text);

  return !(
    (isPropertyAccessExpression(parent) && parent.name === node)  // obj.prop -> prop should not be resolved
    || (isPropertyAssignment(parent) && parent.name === node) // { key: value } -> key should not be resolved
    || (GLOBAL_IDENTIFIERS.has(text) && !isLocal && !isBrowserGlobal) // a local identifier shadows the global one
    || !text
  );
}

/**
 * Generates a unique variable name for a DOM element based on its tag name
 * and parent node context.
 *
 * When the parent is the root node (`this._xdRoot`), the identifier is based
 * solely on the tag name; otherwise the parent name is prepended to ensure
 * uniqueness within nested structures. Hyphens in tag names are replaced
 * with underscores to produce a valid JavaScript identifier.
 *
 * @param node - The `ElementNode` for which to generate the identifier.
 * @param parentNode - The variable name of the parent node.
 * @param index - A numeric suffix to disambiguate sibling elements of the same type.
 * @returns A unique variable name string for the element.
 */
export function getElementIdentifier(node: ElementNode, parentNode: string, index: string): string {
  return getIdentifier(node.tagName, parentNode, index);
}

/**
 * Generates a unique variable name for a text or interpolation node.
 *
 * @param prefix - Optional prefix to use instead of the default `'text'`.
 * @param parentNode - The variable name of the parent node.
 * @param index - A numeric suffix to disambiguate sibling text nodes.
 * @returns A unique variable name string for the text node.
 */
export function getTextIdentifier(prefix = 'text', parentNode: string, index: string): string {
  return getIdentifier(prefix, parentNode, index);
}

/**
 * Generates a unique variable name for a control-flow block (if, else-if, else,
 * for, switch, case, or default), or one of an extension.
 *
 * @param prefix - The block type prefix (`'if'`, `'elseIf'`, `'else'`, etc.): the one of a block of an extension is its
 *   own, which no other block uses.
 * @param parentNode - The variable name of the parent node.
 * @param index - A suffix to disambiguate sibling blocks.
 * @returns A unique variable name string for the block.
 */
export function getBlockIdentifier(prefix: string, parentNode: string, index: string): string {
  return getIdentifier(prefix, parentNode, index);
}

/**
 * Turns a text of the template (a text node, a static attribute value) or a path of a module into a
 * single-quoted string literal for the generated code, escaping the characters that would end
 * the literal or change its value: backslashes, single quotes and line terminators.
 *
 * @param value - The text to turn into a string literal.
 * @returns The single-quoted string literal evaluating to `value`.
 */
export function toStringLiteral(value: string): string {
  const STRING_LITERAL_ESCAPES: Readonly<Dictionary<string, string>> = {
    '\\': '\\\\',
    '\'': '\\\'',
    '\n': '\\n',
    '\r': '\\r'
  };
  return `'${value.replace(/[\\'\n\r\p{Zl}\p{Zp}]/gu, char => STRING_LITERAL_ESCAPES[char] ?? `\\u${char.charCodeAt(0).toString(16)}`)}'`;
}

/**
 * Reads the value of the content of a string literal written by {@link toStringLiteral}, between its quotes.
 *
 * @example
 * fromStringLiteral('/home/o\\\'brien/card'); // "/home/o'brien/card"
 *
 * @param content - The content of the literal, without its quotes.
 * @returns The value.
 */
export function fromStringLiteral(content: string): string {
  return content.replace(/\\(?:u([0-9a-f]{4})|(.))/g, (_match, code: string | undefined, char: string) => {
    if (code !== undefined) {
      return String.fromCharCode(parseInt(code, 16));
    }

    switch (char) {
      case 'n':
        return '\n';

      case 'r':
        return '\r';

      default:
        return char;
    }
  });
}

/**
 * Names a node in the generated code after its prefix (its tag name, or its kind), its index among its siblings and
 * the name of its parent, e.g. `div0__span1`. Two nodes of a module never get the same name: the prefix is encoded so
 * that the name can be read back (see {@link encodeIdentifierPrefix}), and a prefix ending with a digit or a `_` is
 * parted from the index by `$` (`h1$0`), or `x-a1` at the index 0 and `x-a` at the index 10 would both give `x_a10`.
 *
 * @param prefix - The prefix of the name, starting with a letter.
 * @param parentNode - The name of the parent node, {@link ROOT_NODE} at the root.
 * @param index - The index of the node among its siblings: digits, parted by `_` for the branches of a block (`2_1`).
 * @returns The identifier.
 */
function getIdentifier(prefix: string, parentNode: string, index: string): string {
  const encoded = encodeIdentifierPrefix(prefix);
  const name = /[\d_]$/.test(encoded) ? `${encoded}$${index}` : `${encoded}${index}`;
  return parentNode !== ROOT_NODE ? `${parentNode}__${name}` : name;
}

/**
 * Encodes the prefix of the name of a node as a part of a JavaScript identifier, a prefix only of letters, digits and
 * single hyphens as it reads (`my-card` → `my_card`): a `-` becomes `_`, and the characters the generated names are
 * parted with (`_`, `$`, a `-` after another one, which would write the `__` parting a node from its parent) or an
 * identifier cannot hold become an escape of `$` and a letter (`$u`, `$z`, `$m`, `$o` for `.`, `$q` for `:`,
 * `$x<code>x` for the others), which the `$` parting an index, followed by a digit, can't be taken for, nor the
 * suffixes of the names derived from the one of a node (`$element`, `$binding`, `$defer`…): none starts with them.
 *
 * @param prefix - The prefix.
 * @returns The encoded prefix.
 */
function encodeIdentifierPrefix(prefix: string): string {
  return prefix.replace(/[^\p{ID_Continue}]|[_$]/gu, (char, offset: number) => {
    switch (char) {
      case '-':
        return prefix[offset - 1] === '-' ? '$m' : '_';

      case '_':
        return '$u';

      case '$':
        return '$z';

      case '.':
        return '$o';

      case ':':
        return '$q';

      default:
        return `$x${char.codePointAt(0)!.toString(16)}x`;
    }
  });
}

function mapDefaultOptions(options?: ResolveExpressionOptions): Required<ResolveExpressionOptions> {
  return {
    resolver: options?.resolver ?? 'this',
    preserveTypeScript: options?.preserveTypeScript ?? false,
    narrowedSignal: options?.narrowedSignal ?? (() => undefined),
    narrowsRepeatedReads: options?.narrowsRepeatedReads ?? false,
    browserGlobals: options?.browserGlobals ?? '',
    isDiscriminant: options?.isDiscriminant ?? (() => false),
    isCondition: options?.isCondition ?? (() => false),
    variableCall: options?.variableCall ?? (() => undefined)
  };
}

/**
 * Joins the variables of the template two expressions read, as a binding reading both lists them (the conditions of an
 * `@if` chain, the iterable and the track expression of a `@for`), each one once.
 *
 * @param first - The identifiers of the variables the first expression reads, if any.
 * @param second - The identifiers of the variables the second expression reads, if any.
 * @returns The identifiers, the ones of the first expression first, `undefined` when neither reads any.
 */
export function joinVariables(first: readonly number[] | undefined, second: readonly number[] | undefined): readonly number[] | undefined {
  if (!second?.length) {
    return first;
  }

  return first?.length ? first.concat(second.filter(name => !first.includes(name))) : second;
}

/**
 * Tells whether an expression reads nothing that can change: no name at all, as a literal (`'text'`, `1 + 2`, `true`)
 * or a method of a literal (`'a'.toUpperCase()`). Any name, a global included, may read a signal.
 *
 * @param expression - The expression.
 * @returns `true` when the expression reads no name.
 */
export function isConstantExpression(expression: Expression): boolean {
  return !collectReads(expression).length;
}

/**
 * Tells whether an expression is made only of variables of the template, literals and operators, as `item`, `$index + 1` or
 * `size ? 'a' : 'b'`: evaluating it runs no code of the application, a getter or a function, which may read a signal.
 *
 * @param expression - The expression, or a node of it.
 * @param generatorContext - The active template scope context.
 * @returns `true` when the expression reads no signal.
 */
export function isPlainExpression(expression: Node, generatorContext: CompilerContext): boolean {
  if (isIdentifier(expression)) {
    const kind = getKind(expression.text, generatorContext);
    return (expression.text === 'undefined' || kind !== undefined && kind !== 'signal') && !getRuntimeExpression(expression);
  }

  return !RUNNING_CODE.has(expression.kind) && !forEachExpressionChild(expression, child => !isPlainExpression(child, generatorContext));
}