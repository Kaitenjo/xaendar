import type { ExtensionTypescript, Span } from '@xaendar/compiler/extension';
import type { CallExpression, Expression, Identifier, Node, SourceFile, TaggedTemplateExpression, TemplateLiteral } from 'typescript';
import { PlaceholderNames } from '../../models/placeholder-names/placeholder-names.model';
import type { CodeExpression } from '../../types/code-expression.type';
import type { CodeMessageSite } from '../../types/code-message-site.type';
import type { I18nMessage } from '../../types/i18n-message.type';
import type { I18nPlaceholder } from '../../types/i18n-placeholder.type';
import type { MsgOptionsRead } from '../../types/msg-options.type';
import { getDeclaredNames } from '../code-scope/code-scope.utils';
import { getMessageId } from '../message-id/message-id.utils';
import { escapeMessageText } from '../message-text/message-text.utils';
import { findMsgBindings } from '../msg-bindings/msg-bindings.utils';
import { readMsgOptions } from '../msg-options/msg-options.utils';

/**
 * An example of how `msg` is written, which the errors give.
 */
const EXAMPLE = 'msg`Hello, ${name}!`';

/**
 * An example of the call with options, which the errors give.
 */
const OPTIONS_EXAMPLE = "msg({ id: 'greeting' })`Hello, ${name}!`";

/**
 * Extracts the messages a module writes with `msg` of `@xaendar/i18n`, in the order they are written: ``msg`Hello, ${name}!` ``
 * and ``msg({ id, meaning, description })`Hello, ${name}!` ``, whatever the name the module imports `msg` under (`import { msg as t }`,
 * or `i18n.msg` of `import * as i18n`).
 *
 * The text is the one of the template literal as it is written, whitespace and line breaks included (a string of code is
 * exact), in the format of the catalogs: the characters `\`, `{`, `}` and `<` are written `\\`, `\{`, `\}` and `\<`, each
 * interpolation `{name}`, named like the one of a template (`user.name` and `this.user.name`
 * are `user_name`, `formatDate(day)` is `day`, an expression that gives no name `INTERPOLATION`, a number appended to the names the message gives to different expressions; a cast, `!` and parentheses around an expression
 * are no part of its name). The id is the `id` option, else
 * the digest of the text, preceded by the `meaning` and a separator when there is one.
 *
 * It reads the code with the `typescript` it is given, never imports it: the tools pass theirs.
 *
 * @param code - The code of the module, TypeScript or JavaScript.
 * @param fileName - The name of its file, whose extension tells how to read the code (`.ts`, `.tsx`, `.js`…).
 * @param typescript - TypeScript, the module.
 * @returns The messages, none for a module that does not import `msg`; `kind` is `code` and `span` the offsets of the
 *   `msg` expression in `code`.
 * @throws If `msg` is used other than as a tag, its options are not a static object literal, a message has no text but
 *   interpolations, or one is inside the interpolation of another (the span of what is wrong is the `cause`).
 */
export function extractCodeMessages(code: string, fileName: string, typescript: ExtensionTypescript): I18nMessage[] {
  return findCodeMessages(code, fileName, typescript).map(({ message }) => message);
}

/**
 * Finds the messages of a module as {@link extractCodeMessages} does, each with where it is and the code of its
 * interpolations: what a translation of the message is built from.
 *
 * @param code - The code of the module.
 * @param fileName - The name of its file.
 * @param typescript - TypeScript.
 * @returns The messages with their sites, in the order they are written.
 * @throws As {@link extractCodeMessages} does.
 */
export function findCodeMessages(code: string, fileName: string, typescript: ExtensionTypescript): CodeMessageSite[] {
  const source = typescript.createSourceFile(fileName, code, typescript.ScriptTarget.Latest, true);
  const { tags, namespaces } = findMsgBindings(source, typescript);
  const sites = new Array<CodeMessageSite>();
  if (!tags.size && !namespaces.size) {
    return sites;
  }

  const bound = new Set([...tags, ...namespaces]);
  const visit = (node: Node, shadowed: ReadonlySet<string>, atLoad: boolean): void => {
    // The imports and the re-exports of the package name `msg`, and a type never runs, whatever its members are called
    if (typescript.isImportDeclaration(node) || (typescript.isExportDeclaration(node) && node.moduleSpecifier) || isType(node, typescript)) {
      return;
    }

    let scope = shadowed;
    const declared = getDeclaredNames(node, typescript);
    if (declared && [...declared].some(name => bound.has(name) && !shadowed.has(name))) {
      scope = new Set([...shadowed, ...[...declared].filter(name => bound.has(name))]);
    }

    if (typescript.isIdentifier(node) && bound.has(node.text) && !scope.has(node.text) && isReference(node, typescript)) {
      const tag = getTag(node, tags, typescript);
      if (tag) {
        sites.push(readSite(tag, atLoad, source, typescript));
      }
    }

    typescript.forEachChild(node, child => visit(child, scope, atLoad && !isDeferred(child, node, typescript)));
  };

  visit(source, new Set(), true);
  let end = 0;
  for (let i = 0; i < sites.length; i++) {
    const { span } = sites[i];
    if (span.start < end) {
      throw new Error('A msg is written inside the interpolation of another: its text is part of the message of the outer one. Write the inner message in a variable first: const unit = msg`km`; msg`${unit}`', { cause: span });
    }

    end = span.end;
  }

  return sites;
}

/**
 * Tells whether a node is only a type, which nothing is left of when the module runs.
 *
 * @param node - The node.
 * @param typescript - TypeScript.
 * @returns `true` for a type and for what declares one: an interface, an alias, a type parameter.
 */
function isType(node: Node, typescript: ExtensionTypescript): boolean {
  return typescript.isTypeNode(node) ? !typescript.isExpressionWithTypeArguments(node) : typescript.isInterfaceDeclaration(node) || typescript.isTypeAliasDeclaration(node) || typescript.isTypeParameterDeclaration(node);
}

/**
 * Tells whether a node runs later than the one holding it, not when that is evaluated: what a function, a method or an
 * accessor holds, but for its decorators and its computed name, and the value of a field of an instance.
 *
 * @param node - The node.
 * @param parent - The node holding it.
 * @param typescript - TypeScript.
 * @returns `true` when it does.
 */
function isDeferred(node: Node, parent: Node, typescript: ExtensionTypescript): boolean {
  if (typescript.isPropertyDeclaration(parent)) {
    return node === parent.initializer && !parent.modifiers?.some(({ kind }) => kind === typescript.SyntaxKind.StaticKeyword);
  }

  return typescript.isFunctionLike(parent) && !typescript.isDecorator(node) && node !== parent.name;
}

/**
 * Finds the expression naming `msg` an identifier of the module is part of: the identifier of an import, or `ns.msg` for
 * the one of a namespace import.
 *
 * @param identifier - An identifier of the module naming an import of the package.
 * @param tags - The names `msg` is imported under.
 * @param typescript - TypeScript.
 * @returns The expression, `undefined` for a use of the package that is not `msg`.
 */
function getTag(identifier: Identifier, tags: ReadonlySet<string>, typescript: ExtensionTypescript): Expression | undefined {
  if (tags.has(identifier.text)) {
    return identifier;
  }

  const { parent } = identifier;
  return typescript.isPropertyAccessExpression(parent) && parent.expression === identifier && parent.name.text === 'msg' ? parent : undefined;
}

/**
 * Reads the message `msg` is the tag of, or fails when `msg` is used otherwise.
 *
 * @param tag - The expression naming `msg`.
 * @param runsAtLoad - Whether it runs once, when the module is loaded.
 * @param source - The module.
 * @param typescript - TypeScript.
 * @returns The message with its site.
 * @throws If `msg` is not the tag of a template literal, nor the call of one with options.
 */
function readSite(tag: Expression, runsAtLoad: boolean, source: SourceFile, typescript: ExtensionTypescript): CodeMessageSite {
  const { parent } = tag;
  let call: CallExpression | undefined;
  let tagged: Node | undefined = parent;
  if (typescript.isCallExpression(parent) && parent.expression === tag) {
    call = parent;
    tagged = parent.parent;
  }

  if (!tagged || !typescript.isTaggedTemplateExpression(tagged) || tagged.tag !== (call ?? tag)) {
    const span = { start: tag.getStart(source), end: (call ?? tag).end };
    throw new Error(`msg marks the text of a template literal, as a tag: write ${EXAMPLE} or ${OPTIONS_EXAMPLE}, never call it with a string nor use it as a value`, { cause: span });
  }

  return toSite(tagged, runsAtLoad, call && readMsgOptions(call, source, typescript), source, typescript);
}

/**
 * Builds the message of a tagged template literal.
 *
 * @param tagged - The tagged template literal.
 * @param runsAtLoad - Whether it runs once, when the module is loaded.
 * @param options - What its options give, none for the plain tag.
 * @param source - The module.
 * @param typescript - TypeScript.
 * @returns The message with its site.
 * @throws If the template literal has no text but interpolations.
 */
function toSite(tagged: TaggedTemplateExpression, runsAtLoad: boolean, options: MsgOptionsRead | undefined, source: SourceFile, typescript: ExtensionTypescript): CodeMessageSite {
  const span: Span = { start: tagged.getStart(source), end: tagged.end };
  const { parts, expressions } = readTemplate(tagged.template);
  if (!parts.join('')) {
    throw new Error('A msg has no text to translate: write the words of the message in its template literal, e.g. msg`Hello, ${name}!`; a template literal of an interpolation only is the value itself', { cause: span });
  }

  const names = new PlaceholderNames();
  const placeholders = new Array<I18nPlaceholder>();
  const written = new Array<CodeExpression>();
  let text = '';
  for (let i = 0; i < parts.length; i++) {
    text += escapeMessageText(parts[i]);
    if (i < expressions.length) {
      const expression = expressions[i];
      const base = getSource(expression, source, typescript);
      const { name, added } = names.nameOf(base);
      if (added) {
        placeholders.push({ name, kind: 'interpolation', expression: base });
      }

      written.push({ name, source: expression.getText(source), ...(isSequence(expression, typescript) && { isSequence: true }) });
      text += `{${name}}`;
    }
  }

  const { id, meaning, description } = options ?? {};
  const message: I18nMessage = {
    id: getMessageId(text, meaning, id),
    kind: 'code',
    text,
    ...(meaning !== undefined && { meaning }),
    ...(description !== undefined && { description }),
    explicitId: id !== undefined,
    placeholders,
    span
  };
  let first: Node = tagged;
  while (!typescript.isExpressionStatement(first) && first.parent.getStart(source) === span.start) {
    first = first.parent;
  }

  return { message, span, expressions: written, startsStatement: typescript.isExpressionStatement(first), ...(runsAtLoad && { runsAtLoad }) };
}

/**
 * Tells whether an expression is a list of them parted by commas, `a, b`, whose value is the last one.
 *
 * @param expression - The expression.
 * @param typescript - TypeScript.
 * @returns `true` when it is.
 */
function isSequence(expression: Expression, typescript: ExtensionTypescript): boolean {
  return typescript.isBinaryExpression(expression) && expression.operatorToken.kind === typescript.SyntaxKind.CommaToken;
}

/**
 * Reads the texts and the interpolations of a template literal.
 *
 * A text with an escape the language does not read (`\\u` with no digits, which only a tag may hold) is its raw text, as
 * `msg` writes it when it runs.
 *
 * @param template - The template literal.
 * @returns The texts, as the code writes them, with an interpolation between two of them.
 */
function readTemplate(template: TemplateLiteral): { parts: string[]; expressions: Expression[] } {
  if ('text' in template) {
    return { parts: [template.text], expressions: [] };
  }

  const parts = [template.head.text];
  const expressions = new Array<Expression>();
  for (let i = 0; i < template.templateSpans.length; i++) {
    const { expression, literal } = template.templateSpans[i];
    expressions.push(expression);
    parts.push(literal.text);
  }

  return { parts, expressions };
}

/**
 * Gives the source an interpolation is named after: a chain of members, `a.b.c`, or the call with no arguments of one,
 * `a.b()`, written without the parentheses and the types in it (`as`, `satisfies`, `<T>` and `!`), which say nothing of the
 * value a translator reads the name of; any other expression as it is written, but for what wraps it.
 *
 * @param expression - The expression of an interpolation.
 * @param source - The module.
 * @param typescript - TypeScript.
 * @returns The source.
 */
function getSource(expression: Expression, source: SourceFile, typescript: ExtensionTypescript): string {
  return getChain(expression, typescript) ?? unwrap(expression, typescript).getText(source);
}

/**
 * Writes an expression that is a chain of members, or the call with no arguments of one, as `a.b.c` or `a.b()`.
 *
 * @param expression - The expression.
 * @param typescript - TypeScript.
 * @returns The chain, `undefined` for any other expression.
 */
function getChain(expression: Expression, typescript: ExtensionTypescript): string | undefined {
  const node = unwrap(expression, typescript);
  if (typescript.isIdentifier(node)) {
    return node.text;
  }

  if (node.kind === typescript.SyntaxKind.ThisKeyword) {
    return 'this';
  }

  if (typescript.isPropertyAccessExpression(node) && !node.questionDotToken && typescript.isIdentifier(node.name)) {
    const object = getChain(node.expression, typescript);
    return object && `${object}.${node.name.text}`;
  }

  if (typescript.isCallExpression(node) && !node.arguments.length && !node.typeArguments && !node.questionDotToken) {
    const callee = getChain(node.expression, typescript);
    return callee && `${callee}()`;
  }

  return undefined;
}

/**
 * Takes the expression out of the parentheses and the types around it: `as`, `satisfies`, `<T>` and `!`.
 *
 * @param expression - The expression of an interpolation.
 * @param typescript - TypeScript.
 * @returns The expression they are around.
 */
function unwrap(expression: Expression, typescript: ExtensionTypescript): Expression {
  let current = expression;
  while (typescript.isParenthesizedExpression(current) || typescript.isAsExpression(current) || typescript.isSatisfiesExpression(current) || typescript.isTypeAssertionExpression(current) || typescript.isNonNullExpression(current)) {
    current = current.expression;
  }

  return current;
}

/**
 * Tells whether an identifier names a value, or only a property, a label, an import or a declaration: only what names a
 * value uses an import.
 *
 * @param identifier - An identifier of the module.
 * @param typescript - TypeScript.
 * @returns `true` for an identifier that reads the value of its name.
 */
function isReference(identifier: Identifier, typescript: ExtensionTypescript): boolean {
  const { parent } = identifier;
  if (typescript.isPropertyAccessExpression(parent)) {
    return parent.name !== identifier;
  }

  if (typescript.isQualifiedName(parent)) {
    return parent.right !== identifier;
  }

  if (typescript.isExportSpecifier(parent)) {
    return (parent.propertyName ?? parent.name) === identifier;
  }

  if (typescript.isPropertyAssignment(parent) || typescript.isPropertyDeclaration(parent) || typescript.isMethodDeclaration(parent) || typescript.isGetAccessorDeclaration(parent) || typescript.isSetAccessorDeclaration(parent) || typescript.isEnumMember(parent) || typescript.isJsxAttribute(parent)) {
    return parent.name !== identifier;
  }

  if (typescript.isBindingElement(parent)) {
    return parent.propertyName !== identifier && parent.name !== identifier;
  }

  if (typescript.isParameter(parent) || typescript.isVariableDeclaration(parent) || typescript.isFunctionDeclaration(parent) || typescript.isFunctionExpression(parent) || typescript.isClassDeclaration(parent) || typescript.isClassExpression(parent)) {
    return parent.name !== identifier;
  }

  return !typescript.isLabeledStatement(parent) && !typescript.isBreakOrContinueStatement(parent);
}
