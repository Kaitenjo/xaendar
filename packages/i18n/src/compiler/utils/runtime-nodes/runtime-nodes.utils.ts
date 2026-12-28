import {
    ASTNodeType,
    collectReadNames,
    createRuntimeCall,
    FOR_IMPLICIT_VARIABLES,
    toStringLiteral,
    validateExpression,
    type ASTNode,
    type CaseNode,
    type ElementNode,
    type ExtensionNode,
    type ExtensionRegistry,
    type ExtensionRuntimeExpression,
    type ForNode,
    type InterpolationNode,
    type Span
} from '@xaendar/compiler/extension';
import type { CompiledMessage } from '../../../types/compiled-message.type';
import { I18N_PACKAGE_NAME } from '../../constants/i18n-package-name.constant';
import type { MessageNode } from '../../types/message-node.type';
import type { MessageShape } from '../../types/message-shape.type';
import type { MessageSite } from '../../types/message-site.type';
import { compileMessage } from '../compiled-catalog/compiled-catalog.utils';
import { parseMessage } from '../message-parser/message-parser.utils';
import { mergeMessageShapes } from '../message-shape/message-shape.utils';
import { splitMessageTexts } from '../message-texts/message-texts.utils';

/**
 * What the nodes of a message are written with.
 */
type NodesContext = {
  /**
   * The node of each placeholder of the message, by name.
   */
  readonly nodes: MessageSite['nodes'];
  /**
   * The name of the variable holding a part of the message, which no expression of the message reads.
   */
  readonly variable: string;
  /**
   * What the nodes take the place of in the template.
   */
  readonly span: Span;
};

/**
 * Builds the node rendering the content of an element marked with `i18n`, a `@plural` or a `@select` in the locale of the
 * application, for a build holding every locale, made of what a template can write, so that both generators and the
 * hydration treat it as any other.
 *
 * A message without elements is one interpolation, whose text a function of the main entry gives:
 *
 * ```
 * { _translate('id', ["Hello, ",["name"],"!"], [name()]) }
 * { _translateChoice('id', [["count",0,{…}]], count(), { count: () => count() }) }
 * ```
 *
 * A message with elements is a `@for` over the parts of the message, which are the same objects at each run, with a case for
 * each element and each interpolation it may hold, in any language given:
 *
 * ```
 * @for (__part of _messageParts('id', '["Open ",[1,"the file"]]'); track __part.key) {
 *   @switch (__part.key) {
 *     @case (1) { <a (click)="open()">{ _partText(__part) }</a> }
 *     @default { { _partText(__part) } }
 *   }
 * }
 * ```
 *
 * The `@for` moves the rows by key when the language orders them differently, so an element keeps its nodes, its components
 * and its state. Each one is a copy of the node of the template, holding a text when it holds no element in any language,
 * else a `@for` over its own parts.
 *
 * @param site - The message.
 * @param translations - Its translations, as `parseMessage` reads them: the languages the code can render.
 * @param span - What the node takes the place of: the content of the element, the block.
 * @param registry - The extensions the template was parsed with.
 * @returns The node.
 */
export function buildRuntimeNode({ message: { id }, source, owner, nodes }: MessageSite, translations: ReadonlyArray<readonly MessageNode[]>, span: Span, registry: ExtensionRegistry): InterpolationNode | ForNode {
  const parsed = parseMessage(source, id);
  // The text of the template keeps its whitespace: what a build in the source locale renders
  const compiled = compileMessage(parsed, id);
  const shape = mergeMessageShapes([parsed, ...translations]);
  const selector = owner.type === ASTNodeType.Extension ? owner.parameters[0] : undefined;
  if (!shape.elements.size) {
    return selector
      ? callRuntime('_translateChoice', [toStringLiteral(id), writeMessage(compiled), '__value', ...writeValues(shape, nodes)], span, { ...listValues(shape, nodes), __value: selector })
      : translateText(id, compiled, parsed, nodes, span);
  }

  const context: NodesContext = { nodes, variable: findFreeVariable(owner, registry), span };
  const args = [toStringLiteral(id), toStringLiteral(JSON.stringify(compiled))];
  return buildParts(selector ? callRuntime('_choiceParts', [...args, '__value'], span, { __value: selector }) : callRuntime('_messageParts', args, span), shape, context);
}

/**
 * Builds the content of an element marked with `i18n` whose elements every language writes in the same places, so that nothing
 * moves when the locale changes: the elements of the template, and an interpolation for each text around and inside them.
 *
 * ```
 * { _messageText('id', 0, "Read ") }<a href="/terms">{ _messageText('id', 1, "the terms") }</a>.
 * ```
 *
 * A text every language writes alike, as the full stop above, is the one of the template, with its whitespace: the line breaks
 * around the elements of a message are no difference.
 *
 * @param site - The message.
 * @param translations - Its translations in every catalog the application loads.
 * @param span - The content of the element.
 * @returns The nodes, `undefined` for a message `buildRuntimeNode` renders: one without elements, whose elements a language
 *   writes elsewhere, or with an element ref, which must not be read out of its element whatever the languages do (see
 *   `trackMessageRefs`).
 */
export function buildStaticNodes({ message: { id, text }, source, nodes }: MessageSite, translations: ReadonlyArray<readonly MessageNode[]>, span: Span): ASTNode[] | undefined {
  const parsed = parseMessage(source, id);
  const { tags, texts } = splitMessageTexts(parsed);
  // The message as the catalogs write it, which the translations are compared with, then the translations
  const languages = [parseMessage(text, id), ...translations].map(splitMessageTexts);
  const places = tags.join();
  if (!tags.length || languages.some(language => language.tags.join() !== places) || Array.from(nodes.values()).some(node => node.type === ASTNodeType.Element && node.ref)) {
    return undefined;
  }

  let position = 0;
  const buildText = (textSpan: Span): ASTNode[] => {
    const at = position++;
    const written = languages.map(language => language.texts[at]);
    const [first, ...others] = written.map(parts => writeMessage(compileMessage(parts, id)));
    if (others.every(other => other === first)) {
      return texts[at].map((part): ASTNode => part.kind === 'argument'
        ? { ...(nodes.get(part.name) as InterpolationNode) }
        : { type: ASTNodeType.Text, value: (part as Extract<MessageNode, { kind: 'text' }>).value, span: textSpan });
    }

    const shape = mergeMessageShapes(written);
    return [callRuntime('_messageText', [toStringLiteral(id), String(at), writeMessage(compileMessage(texts[at], id)), ...writeValues(shape, nodes)], textSpan, listValues(shape, nodes))];
  };
  const buildContent = (parts: readonly MessageNode[], contentSpan: Span): ASTNode[] => {
    const content = buildText(contentSpan);
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.kind === 'element') {
        const element = nodes.get(part.name) as ElementNode;
        content.push({ ...element, children: buildContent(part.children, getContentSpan(element) ?? contentSpan) }, ...buildText(contentSpan));
      }
    }

    return content;
  };
  return buildContent(parsed, span);
}

/**
 * Gives the span of what an element of the template holds.
 *
 * @param element - The element.
 * @returns The span, `undefined` for an element holding nothing.
 */
function getContentSpan({ children }: ElementNode): Span | undefined {
  return children.length ? { start: children[0].span.start, end: children[children.length - 1].span.end } : undefined;
}

/**
 * Builds the interpolation of a message that is a text, its interpolations given as values, in the order they are written.
 *
 * @param id - The id of the message.
 * @param compiled - The message, compiled.
 * @param parsed - Its parts.
 * @param nodes - The node of each placeholder.
 * @param span - What the interpolation takes the place of.
 * @returns The interpolation.
 */
function translateText(id: string, compiled: CompiledMessage, parsed: readonly MessageNode[], nodes: MessageSite['nodes'], span: Span): InterpolationNode {
  const args = [toStringLiteral(id), writeMessage(compiled)];
  const values: Record<string, ExtensionRuntimeExpression> = {};
  const written = parsed.filter(node => node.kind === 'argument');
  for (let i = 0; i < written.length; i++) {
    values[`__${i}`] = nodes.get(written[i].name) as InterpolationNode;
  }

  if (written.length) {
    args.push(`[${Object.keys(values).join(', ')}]`);
  }

  return callRuntime('_translate', args, span, values);
}

/**
 * Builds the `@for` over the parts of a message, or of an element of it.
 *
 * @param parts - The interpolation giving the parts.
 * @param shape - What they may be.
 * @param context - What the nodes are written with.
 * @returns The `@for`.
 */
function buildParts({ expression }: InterpolationNode, shape: MessageShape, context: NodesContext): ForNode {
  const { nodes, variable, span } = context;
  const cases = new Array<CaseNode>();
  for (const [name, content] of shape.elements) {
    cases.push(buildCase(name, buildElement(nodes.get(name) as ElementNode, content, context), span));
  }

  for (const name of shape.names) {
    cases.push(buildCase(toStringLiteral(name), { ...(nodes.get(name) as InterpolationNode) }, span));
  }

  cases.push(buildCase(null, callRuntime('_partText', [variable], span), span));
  const key = `${variable}.key`;
  return {
    type: ASTNodeType.For,
    itemAlias: variable,
    iterableExpression: expression,
    iterableSource: expression.getText(),
    trackExpression: validateExpression(key).node,
    trackSource: key,
    // Renamed, so that the content of the message still reads the ones of the `@for` holding it
    implicitAliases: new Map(FOR_IMPLICIT_VARIABLES.map(name => [name, `${variable}${name}`])),
    implicitAliasSpans: new Map(),
    children: [{ type: ASTNodeType.Switch, expression: validateExpression(key).node, children: cases, span }],
    empty: null,
    span
  };
}

/**
 * Builds the element of a message: the one of the template, with its attributes, its bindings, its events and its directives,
 * holding what the language shown writes in it.
 *
 * @param element - The element of the template.
 * @param shape - What it may hold.
 * @param context - What the nodes are written with.
 * @returns The element.
 */
function buildElement(element: ElementNode, shape: MessageShape, context: NodesContext): ElementNode {
  const span = getContentSpan(element);
  // A translation writes something in an element exactly when the source does
  if (!span) {
    return { ...element };
  }

  const { nodes, variable } = context;
  return {
    ...element,
    children: [shape.elements.size
      ? buildParts(callRuntime('_contentParts', [variable], span), shape, { ...context, span })
      : callRuntime('_partText', [variable, ...writeValues(shape, nodes)], span, listValues(shape, nodes))]
  };
}

/**
 * Builds a branch of the `@switch` on a part.
 *
 * @param condition - The key of the part, as an expression, `null` for the `@default`.
 * @param child - What the branch renders.
 * @param span - What the nodes take the place of.
 * @returns The branch.
 */
function buildCase(condition: string | null, child: ElementNode | InterpolationNode, span: Span): CaseNode {
  return { type: ASTNodeType.Case, condition: condition === null ? null : [condition], conditionSpans: condition === null ? [] : [span], children: [child], span };
}

/**
 * Writes the argument giving the values of the interpolations of a text, a function each, by name (see {@link listValues}).
 *
 * @param shape - What the text may hold.
 * @param nodes - The node of each placeholder.
 * @returns The argument, none for a text with no interpolation.
 */
function writeValues(shape: MessageShape, nodes: MessageSite['nodes']): string[] {
  const names = Object.keys(listValues(shape, nodes));
  return names.length ? [`{ ${[...shape.names].map((name, index) => `${toStringLiteral(name)}: ${names[index]}`).join(', ')} }`] : [];
}

/**
 * Lists the expressions {@link writeValues} writes, evaluated only when the text shown holds them.
 *
 * @param shape - What the text may hold.
 * @param nodes - The node of each placeholder.
 * @returns The expressions, by the name standing for each.
 */
function listValues({ names }: MessageShape, nodes: MessageSite['nodes']): Record<string, ExtensionRuntimeExpression> {
  return Object.fromEntries(Array.from(names, (name, index) => [`__${index}`, { expression: (nodes.get(name) as InterpolationNode).expression, deferred: true }]));
}

/**
 * Writes a compiled message as an expression.
 *
 * @param message - The message.
 * @returns The expression.
 */
function writeMessage(message: CompiledMessage): string {
  return typeof message === 'string' ? toStringLiteral(message) : JSON.stringify(message);
}

/**
 * Builds the interpolation calling a function of the main entry.
 *
 * @param name - The name of the function.
 * @param args - Its arguments.
 * @param span - What the interpolation takes the place of.
 * @param expressions - The expressions of the template the arguments hold.
 * @returns The interpolation.
 */
function callRuntime(name: string, args: readonly string[], span: Span, expressions?: Readonly<Record<string, ExtensionRuntimeExpression>>): InterpolationNode {
  return createRuntimeCall({ module: I18N_PACKAGE_NAME, name }, args, span, expressions);
}

/**
 * Finds a name for the variable holding a part of a message that nothing the message holds reads, a member of the component
 * included: no variable of a template starts with `__`.
 *
 * @param owner - What holds the message.
 * @param registry - The extensions the template was parsed with.
 * @returns The name.
 */
function findFreeVariable(owner: ElementNode | ExtensionNode, registry: ExtensionRegistry): string {
  const read = [...collectReadNames([owner], registry)];
  let variable = '__part';
  while (read.some(name => name.startsWith(variable))) {
    variable = `_${variable}`;
  }

  return variable;
}
