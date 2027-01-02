import type { ExtensionTypescript, Span } from '@xaendar/compiler/extension';
import type { CallExpression, Expression, Identifier, Node, SourceFile, TaggedTemplateExpression } from 'typescript';
import { CodeMessageBuilder, readLiteral } from '../../models/code-message-builder/code-message-builder.model';
import type { CodeExpression } from '../../types/code-expression.type';
import type { CodeMessageSite } from '../../types/code-message-site.type';
import type { I18nMessage } from '../../types/i18n-message.type';
import type { I18nPlaceholder } from '../../types/i18n-placeholder.type';
import type { MsgBindings } from '../../types/msg-bindings.type';
import type { MsgFunction } from '../../types/msg-function.type';
import type { MsgOptionsRead } from '../../types/msg-options.type';
import { getDeclaredNames } from '../code-scope/code-scope.utils';
import { getMessageId } from '../message-id/message-id.utils';
import { findMsgBindings } from '../msg-bindings/msg-bindings.utils';
import { isMsgFunction } from '../msg-function/msg-function.utils';
import { readMsgOptions } from '../msg-options/msg-options.utils';
import { orderPluralForms, readPluralForms } from '../plural-forms/plural-forms.utils';

/**
 * An example of how `msg` is written, which the errors give.
 */
const EXAMPLE = 'msg`Hello, ${name}!`';

/**
 * An example of the call with options, which the errors give.
 */
const OPTIONS_EXAMPLE = "msg({ id: 'greeting' })`Hello, ${name}!`";

/**
 * An example of a plural, which the errors give.
 */
const PLURAL_EXAMPLE = 'msgPlural(count, { one: `${count} file`, other: `${count} files` })';

/**
 * Extracts the messages a module writes with `msg` and `msgPlural` of `@xaendar/i18n`, in the order they are written: ``msg`Hello, ${name}!` ``
 * and ``msg({ id, meaning, description })`Hello, ${name}!` ``, whatever the name the module imports `msg` under (`import { msg as t }`,
 * or `i18n.msg` of `import * as i18n`).
 *
 * A `msgPlural` is one message with its forms, `{count, plural, =0 {…} one {…} other {…}}`, whose `kind` is `plural`, as the
 * one of a `@plural` block: the forms are in the order of the catalogs, whatever the one of the code.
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
 * @returns The messages, none for a module that imports neither; `span` is the offsets of the expression in `code`.
 * @throws If `msg` is used other than as a tag or `msgPlural` than as a call, its forms or its options are not a static object literal, a message has no text but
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
  const bindings = findMsgBindings(source, typescript);
  const { functions, namespaces } = bindings;
  const sites = new Array<CodeMessageSite>();
  if (!functions.size && !namespaces.size) {
    return sites;
  }

  const bound = new Set([...functions.keys(), ...namespaces]);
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
      const marker = getMarker(node, bindings, typescript);
      if (marker) {
        sites.push((marker.name === 'msg' ? readSite : readPluralSite)(marker.expression, atLoad, source, typescript));
      }
    }

    typescript.forEachChild(node, child => visit(child, scope, atLoad && !isDeferred(child, node, typescript)));
  };

  visit(source, new Set(), true);
  let end = 0;
  for (let i = 0; i < sites.length; i++) {
    const { span, message } = sites[i];
    if (span.start < end) {
      if (message.kind === 'plural') {
        throw new Error('A msgPlural is written inside another message, and a language may need the whole sentence to change with the number. Write the sentence in each form: msgPlural(count, { one: `Delete ${count} file?`, other: `Delete ${count} files?` })', { cause: span });
      }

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
 * Finds the function marking a message an identifier of the module names: the identifier of an import, or `ns.msg` for the
 * one of a namespace import.
 *
 * @param identifier - An identifier of the module naming an import of the package.
 * @param bindings - The names of the imports.
 * @param typescript - TypeScript.
 * @returns The function and the expression naming it, `undefined` for another use of the package.
 */
function getMarker(identifier: Identifier, { functions }: MsgBindings, typescript: ExtensionTypescript): { readonly name: MsgFunction, readonly expression: Expression } | undefined {
  const name = functions.get(identifier.text);
  if (name) {
    return { name, expression: identifier };
  }

  const { parent } = identifier;
  return typescript.isPropertyAccessExpression(parent) && parent.expression === identifier && isMsgFunction(parent.name.text) ? { name: parent.name.text, expression: parent } : undefined;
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

  const options = call && readMsgOptions(call.arguments.length === 1 ? call.arguments[0] : undefined, { start: call.getStart(source), end: call.end }, 'msg', source, typescript);
  return toSite(tagged, runsAtLoad, options, source, typescript);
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
  const { parts, expressions } = readLiteral(tagged.template);
  if (!parts.join('')) {
    throw new Error('A msg has no text to translate: write the words of the message in its template literal, e.g. msg`Hello, ${name}!`; a template literal of an interpolation only is the value itself', { cause: span });
  }

  const builder = new CodeMessageBuilder(source, typescript);
  const text = builder.write(tagged.template);
  return {
    message: toMessage('code', text, options, builder.placeholders, span),
    span,
    expressions: expressions.map(expression => builder.describe(expression)),
    startsStatement: startsStatement(tagged, source, typescript),
    ...(runsAtLoad && { runsAtLoad })
  };
}

/**
 * Reads the plural a `msgPlural` marks: one message holding every form, as the one of a `@plural` block, so that a block and a
 * call with the same forms have the same id.
 *
 * @param callee - The expression naming `msgPlural`.
 * @param runsAtLoad - Whether it runs once, when the module is loaded.
 * @param source - The module.
 * @param typescript - TypeScript.
 * @returns The message with its site.
 * @throws If `msgPlural` is not called with a count and its forms, or these are not what `readPluralForms` reads.
 */
function readPluralSite(callee: Expression, runsAtLoad: boolean, source: SourceFile, typescript: ExtensionTypescript): CodeMessageSite {
  const { parent } = callee;
  const call = typescript.isCallExpression(parent) && parent.expression === callee ? parent : undefined;
  const span: Span = { start: callee.getStart(source), end: (call ?? callee).end };
  const args = call?.arguments ?? [];
  if (args.length < 2 || args.length > 3 || args.some(argument => typescript.isSpreadElement(argument))) {
    throw new Error(`msgPlural is called with the number, the text of each form and the options, and is never used as a value: write ${PLURAL_EXAMPLE}`, { cause: span });
  }

  const [count, argument, optionsArgument] = args;
  const forms = readPluralForms(argument, source, typescript);
  const options = optionsArgument && readMsgOptions(optionsArgument, span, 'msgPlural', source, typescript);
  const builder = new CodeMessageBuilder(source, typescript);
  // The names follow the text, which writes the forms in the order of the catalogs; the values are read as the code writes them
  const selector = builder.nameOf(count);
  const text = `{${selector}, plural, ${orderPluralForms(forms).map(({ label, text }) => `${label} {${builder.write(text)}}`).join(' ')}}`;
  const expressions = new Map<string, CodeExpression>();
  for (const expression of [count, ...forms.flatMap(({ text }) => readLiteral(text).expressions)]) {
    const described = builder.describe(expression);
    expressions.set(described.name, expressions.get(described.name) ?? described);
  }

  return {
    message: toMessage('plural', text, options, builder.placeholders, span),
    span,
    callee: callee.getText(source),
    expressions: [...expressions.values()],
    startsStatement: startsStatement(parent, source, typescript),
    ...(runsAtLoad && { runsAtLoad })
  };
}

/**
 * Puts together the parts of a message.
 *
 * @param kind - What the message is.
 * @param text - Its text.
 * @param options - What its options give, if any.
 * @param placeholders - Its placeholders.
 * @param span - The span of its expression.
 * @returns The message.
 */
function toMessage(kind: 'code' | 'plural', text: string, { id, meaning, description }: MsgOptionsRead = {}, placeholders: readonly I18nPlaceholder[], span: Span): I18nMessage {
  return {
    id: getMessageId(text, meaning, id),
    kind,
    text,
    ...(meaning !== undefined && { meaning }),
    ...(description !== undefined && { description }),
    explicitId: id !== undefined,
    placeholders,
    span
  };
}

/**
 * Tells whether an expression is the first thing a statement of a list writes: the one of an `if`, of an `else` or of a loop
 * goes on from nothing, and a `;` before it would take its place.
 *
 * @param expression - The expression of a message.
 * @param source - The module.
 * @param typescript - TypeScript.
 * @returns `true` for an expression statement starting with it, which may follow another one.
 */
function startsStatement(expression: Node, source: SourceFile, typescript: ExtensionTypescript): boolean {
  const start = expression.getStart(source);
  let first = expression;
  while (!typescript.isExpressionStatement(first) && first.parent.getStart(source) === start) {
    first = first.parent;
  }

  const { parent } = first;
  return typescript.isExpressionStatement(first) && (typescript.isSourceFile(parent) || typescript.isBlock(parent) || typescript.isModuleBlock(parent) || typescript.isCaseOrDefaultClause(parent));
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
