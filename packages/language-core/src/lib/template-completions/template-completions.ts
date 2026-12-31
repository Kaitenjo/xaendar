import { type ComponentContentTemplateMetadata, type ComponentOrDirectiveMetadata, type DirectiveMetadata, type ExtensionAttributeCompletion, type ExtensionAttributeContext, type ExtensionDirectiveCompletionContext, type ExtensionRegistry, findDirectiveEntries, getAttributeValueContext, getBindingContext, getContentTemplateContext, getExpressionContext, getImportContext, getImportInsertion, getImportPathContext, getKeywordContext, getSelectorContext, getTagAttributes, getTriggerContext, type KeywordContext, parseExportParts, parseImportStatements, resolveShimPosition, type Span, type TriggerContext } from '@xaendar/compiler';
import { CSS_UNITS, KEY_MODIFIERS, toModelChangeEvent } from '@xaendar/internals';
import { dirname } from 'node:path';
import { type Declaration, type Expression, forEachChild, type Identifier, isClassDeclaration, isImportDeclaration, isNamespaceImport, isPropertyAccessExpression, isVariableDeclaration, isVariableStatement, type Node, ScriptElementKind, type SourceFile, type Symbol, SymbolFlags, type Type, type TypeChecker, TypeFlags } from 'typescript';
import { analyzeCompletionTemplate, getTemplateProject, resolveExportCandidates, resolveImportCandidates, resolveModuleExports, resolveModuleMetadatas, resolveTemplateImports } from '../template-analysis/template-analysis';
import type { DeclarationSummary } from '../types/declaration-summary.type';
import type { ExtensionErrorReporter } from '../types/extension-error-reporter.type';
import type { ShimPosition } from '../types/shim-position.type';
import type { TemplateAnalysis } from '../types/template-analysis.type';
import type { TemplateCompletion } from '../types/template-completion.type';
import { getComponentParts } from '../utils/component-parts/component-parts.utils';
import { getCssProperties } from '../utils/css-properties/css-properties.utils';
import { callExtension } from '../utils/extension-editor/extension-editor.utils';
import { listModuleEntries } from '../utils/module-entries/module-entries.utils';
import { toModulePath } from '../utils/module-path/module-path.utils';
import { normalizeFileName, resolvePosixPath } from '../utils/path/path.utils';
import { getSymbolKind } from '../utils/symbol-kind/symbol-kind.utils';
import { readSsr } from '../utils/xaendar-config/xaendar-config.utils';

/**
 * Matches the name of a style binding being written: the property, and the unit after it, if a `.` follows it.
 */
const STYLE_BINDING_RE = /^style\.([^.]*)(?:\.([^.]*))?$/;

/**
 * Matches the name of a key event being written: the parts written after its event, each one followed by a dot, and the
 * part being written.
 */
const KEY_EVENT_RE = /^key(?:down|up)\.((?:[^.]*\.)*)([^.]*)$/;

/**
 * Matches the static value of an `exportparts` written up to an offset, also as `attr.exportparts` and in any case: the
 * name of the attribute, the quote opening its value, and its text so far, without the quote closing it.
 */
const EXPORT_PARTS_RE = /(?:^|[\s({])((?:attr\.)?exportparts)\s*=\s*(["'])([^"'{}]*)$/i;

/**
 * The detail of the completion of a content template, by the kind of the query reading it.
 */
const CONTENT_TEMPLATE_DETAILS: Readonly<Record<ComponentContentTemplateMetadata['kind'], string>> = {
  optional: 'Content template',
  required: 'Content template (required)',
  all: 'Content template (any number)'
};

/**
 * The keys proposed by the completions of the name of a key event, the ones most listened to, written as
 * `parseKeyEvent` reads them.
 */
const COMMON_KEYS: readonly string[] = ['enter', 'escape', 'space', 'tab', 'backspace', 'delete', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'home', 'end', 'pageup', 'pagedown'];

/**
 * The snippet writing the block of each keyword.
 */
const KEYWORD_SNIPPETS: Readonly<Record<KeywordContext['keywords'][number], string>> = {
  'if': '@if ($1) {\n\t$0\n}',
  'else': '@else {\n\t$0\n}',
  'else if': '@else if ($1) {\n\t$0\n}',
  'for': '@for (item of $1) {\n\t$0\n}',
  'empty': '@empty {\n\t$0\n}',
  'switch': '@switch ($1) {\n\t@case ($2) {\n\t\t$0\n\t}\n}',
  'case': '@case ($1) {\n\t$0\n}',
  'default': '@default {\n\t$0\n}',
  'hydrate': '@hydrate (${1:idle}) {\n\t$0\n}',
  'client': '@client {\n\t$0\n}',
  'placeholder': '@placeholder {\n\t$0\n}',
  'try': '@try {\n\t$1\n} @catch (${2:error}) {\n\t$0\n}',
  'catch': '@catch (${1:error}) {\n\t$0\n}',
  'defer': '@defer (${1:idle}) {\n\t$0\n}',
  'await': '@await ($1) {\n\t$0\n}',
  'loading': '@loading {\n\t$0\n}',
  'error': '@error (${1:error}) {\n\t$0\n}',
  'import': '@import { $2 } from \'$1\';',
  'render': '@render $1($0)',
  'let': '@let $1 = $0;'
};

/**
 * The snippet writing each name of a trigger, or of a parameter of a `@placeholder` or of a `@loading`, followed by
 * something to fill: the others are written as they are.
 */
const TRIGGER_SNIPPETS: Readonly<Partial<Record<TriggerContext['names'][number], string>>> = {
  'timer': 'timer(${1:500ms})',
  'when': 'when $0',
  'prefetch': 'prefetch ',
  'minimum': 'minimum ${1:500ms}',
  'after': 'after ${1:100ms}'
};

/**
 * The names of the triggers followed by something having completions of its own, the expression of `when` and the
 * trigger following `prefetch`: the completions are proposed there again once the snippet is inserted.
 */
const RETRIGGERING_TRIGGERS: ReadonlySet<TriggerContext['names'][number]> = new Set(['when', 'prefetch']);

/**
 * The keywords whose snippet starts on an expression or on the path of a module, which have completions of their own:
 * the completions are proposed there again once the snippet is inserted.
 */
const RETRIGGERING_KEYWORDS: ReadonlySet<KeywordContext['keywords'][number]> = new Set(['if', 'else if', 'for', 'switch', 'await', 'import']);

/**
 * The keywords of the blocks only a project rendering on the server can write, which the type-check rejects elsewhere,
 * along with the `@placeholder` of a `@client`: the one of a `@defer` is written in any project.
 */
const SERVER_KEYWORDS: ReadonlySet<KeywordContext['keywords'][number]> = new Set(['hydrate', 'client']);

/**
 * The kinds of the symbols that are only types, which an expression cannot read.
 */
const TYPE_KINDS: ReadonlySet<TemplateCompletion['kind']> = new Set([ScriptElementKind.interfaceElement, ScriptElementKind.typeElement]);

/**
 * The types of the values an event has nothing to call on: the primitive ones, whose methods only give another value.
 */
const PRIMITIVE_TYPES = TypeFlags.StringLike | TypeFlags.NumberLike | TypeFlags.BigIntLike | TypeFlags.BooleanLike | TypeFlags.EnumLike | TypeFlags.ESSymbolLike | TypeFlags.VoidLike | TypeFlags.Null | TypeFlags.Never | TypeFlags.Unknown;

/**
 * Matches the names of the shim no template writes: the component, the function holding the type-check code, and the
 * ones that code declares for itself.
 */
const SHIM_NAME_RE = /^(?:root$|typeCheck$|\$\$|__)/;

/**
 * Asks TypeScript the completions at an offset of a template, through the position of the shim it is mapped onto:
 * the members of the component, of an object, the variables of the template in scope.
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @returns The completions, none if the offset is not in an expression.
 */
export function getTemplateCompletions(analysis: TemplateAnalysis, offset: number): TemplateCompletion[] {
  const shimPosition = findShimPosition(analysis, offset);
  if (!shimPosition) {
    return [];
  }

  const completions = analysis.languageService.getCompletionsAtPosition(analysis.shimPath, shimPosition.position, {});
  return completions?.entries
    .filter(({ name }) => completions.isMemberCompletion || !SHIM_NAME_RE.test(name))
    .map(({ name, kind, sortText }) => ({ name, kind, sortText })) ?? [];
}

/**
 * Proposes the completions of an expression being written at an offset of a template, asking TypeScript about the
 * template closed at the offset, or about its outline when a mistake elsewhere keeps that from compiling (see
 * `getExpressionContext`), so that they are proposed while it doesn't compile:
 * - on an identifier read from the component, in an interpolation (in the text or as the value of an attribute), in
 *   the arguments of the method of an event, in the condition of `@if`, `@else if`, `@for` or `@switch` or in the values
 *   of a `@case`: the variables of the template in scope (`$event` in the arguments), in the order they are declared,
 *   then the symbols the template imports together with the fields and then the methods of the classes of the component,
 *   then the ones inherited from `CustomElement`, then the ones inherited from the DOM, then the exports of the files of
 *   the project the template doesn't import yet, which add their `@import` to the template when chosen;
 * - on a variable of the template, or the beginning of `$event`: the variables of the template in scope;
 * - after the dot of an object: its members;
 * - on the method an event calls: what it can call, or call a method of, as `busy.set()` does (see {@link isCallable}): of
 *   the component, the methods before the variables of the template and the fields; of an object, after its dot, its
 *   members; of the exports the template could import, the functions.
 *
 * After the `(` of a call, which triggers the completions, nothing is proposed, except in the arguments of the
 * method of an event, where `$event` can be passed, and after the `(` opening a condition.
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param components - The files of the components using the template, mapped to the names of their classes using it.
 * @param triggerCharacter - The character whose typing triggered the completion, if any.
 * @param registry - The compiler extensions of the project, which the blocks and the elements they add are read with.
 * @returns The completions, none if neither the closed template nor its outline compiles, `undefined` if the offset is not in an expression.
 */
export async function getTemplateExpressionCompletions(templatePath: string, source: string, offset: number, components: ReadonlyMap<string, readonly string[]>, triggerCharacter?: string, registry?: ExtensionRegistry): Promise<TemplateCompletion[] | undefined> {
  const context = getExpressionContext(source, offset, registry);
  if (!context) {
    return undefined;
  }

  const { kind, span } = context;
  const isAsked = triggerCharacter !== '(' || kind === 'argument' || kind === 'condition' || kind === 'render';
  // A mistake elsewhere in the template leaves its outline, which knows nothing of what is declared after the offset
  const analysis = isAsked ? await analyzeCompletionTemplate(templatePath, context.source, components, registry) ?? await analyzeCompletionTemplate(templatePath, context.outline, components, registry) : undefined;
  // The identifier is not in the type-check body of an element failing type-checking, e.g. missing a required property
  const identifier = analysis && findShimPosition(analysis, span.start);
  if (!identifier) {
    return [];
  }

  const { shimFile, position } = identifier;
  const checker = analysis.languageService.getProgram()!.getTypeChecker();
  const isHandler = kind === 'handler';
  // The object whose member is being written: `root`, the component, for a name the template does not declare
  const { parent } = findNode(shimFile, position);
  const object = isPropertyAccessExpression(parent) && parent.name.getStart() === position ? parent.expression : undefined;
  const callable = object && isHandler ? getCallableMembers(checker, object) : undefined;
  // The completions replace the identifier written so far, `$` included, which is not part of a word of the editor
  const members = (object ? getTemplateCompletions(analysis, offset) : [])
    .filter(({ name }) => !callable || callable.has(name))
    .map((completion): TemplateCompletion => ({ ...completion, replacementSpan: span }));
  const isComponent = object?.getText() === 'root';
  if (object && !isComponent) {
    return members;
  }

  // The variables come first, in the order they are declared (e.g. the item of a `@for`, then its implicit variables), but for the methods an event calls
  const variables = getTemplateNames(analysis, identifier, isHandler);
  const names = new Set(variables);
  const proposed = variables.map((name, index): TemplateCompletion => ({ name, kind: ScriptElementKind.letElement, sortText: `${isHandler ? 1 : 0}${String(index).padStart(3, '0')}`, replacementSpan: span }));

  // The members of the component, sorted by the class declaring them
  const origins = getMemberOrigins(analysis, identifier);
  for (let i = 0; i < members.length; i++) {
    const member = members[i];
    if (!names.has(member.name)) {
      proposed.push({ ...member, sortText: getMemberSortText(origins.get(member.name)!, (member.kind === ScriptElementKind.memberFunctionElement) === isHandler) });
    }
  }

  /*
    The symbols the template imports, with the members of its classes, then the ones of the project it could import:
    values only, the ones named like a member left out, since importing them would be an error
  */
  const symbols = isComponent ? getImportedSymbolCompletions(analysis, identifier, span, isHandler).concat(getExportCompletions(analysis, templatePath, source, components, span, isHandler)) : [];
  for (let i = 0; i < symbols.length; i++) {
    const symbol = symbols[i];
    if (!TYPE_KINDS.has(symbol.kind) && !origins.has(symbol.name) && !names.has(symbol.name)) {
      proposed.push(symbol);
    }
  }

  return proposed;
}

/**
 * Proposes the blocks whose keyword is being written after a `@` at an offset of a template (see `getKeywordContext`),
 * as snippets writing the whole block, its condition and body to fill: the item of a `@for` is written as `item`, its
 * iterable is filled first. The completions are proposed again in a condition or in a path once the snippet is inserted.
 *
 * The blocks of the rendering on the server are left out when the nearest `xaendar.json` declares no `ssr`, as the
 * type-check rejects them there: without the file where the project renders is not known, and they are proposed.
 *
 * The keywords of the blocks the extensions of the compiler add follow, as they describe them (`ExtensionEditor.keywords`):
 * the detail shown beside them, and the snippet writing the block after its `@` (`insert`, the keyword alone by default).
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param registry - The compiler extensions of the project, which the blocks and the elements they add are read with.
 * @returns The completions, `undefined` if the offset is not on the keyword of a block.
 */
export function getTemplateKeywordCompletions(templatePath: string, source: string, offset: number, registry?: ExtensionRegistry): TemplateCompletion[] | undefined {
  const context = getKeywordContext(source, offset, registry);
  if (!context) {
    return undefined;
  }

  const { keywords, span, clientPlaceholder, extensions = [] } = context;
  const available = readSsr(dirname(templatePath)) === false ? keywords.filter(keyword => !isServerKeyword(keyword, !!clientPlaceholder)) : keywords;
  const completions = available.map((keyword, index): TemplateCompletion => ({
    name: `@${keyword}`,
    kind: ScriptElementKind.keyword,
    sortText: String(index),
    replacementSpan: span,
    snippet: KEYWORD_SNIPPETS[keyword],
    retrigger: RETRIGGERING_KEYWORDS.has(keyword)
  }));

  // The keywords of the extensions come after the ones of the compiler, in the order the extensions describe them
  for (let i = 0; i < extensions.length; i++) {
    const { keyword, detail, insert } = extensions[i];
    completions.push({
      name: `@${keyword}`,
      kind: ScriptElementKind.keyword,
      sortText: String(available.length + i),
      detail,
      replacementSpan: span,
      snippet: insert === undefined ? undefined : `@${insert}`
    });
  }

  return completions;
}

/**
 * Tells whether a keyword renders only in a project rendering on the server: `@hydrate`, `@client` and the
 * `@placeholder` of a `@client`.
 *
 * @param keyword - The keyword.
 * @param clientPlaceholder - Whether a `@placeholder` written there follows a `@client`.
 * @returns `true` for a keyword of the rendering on the server.
 */
function isServerKeyword(keyword: KeywordContext['keywords'][number], clientPlaceholder: boolean): boolean {
  return SERVER_KEYWORDS.has(keyword) || (keyword === 'placeholder' && clientPlaceholder);
}

/**
 * Proposes the names that can be written at an offset of a template between the parentheses of a block taking
 * keywords (see `getTriggerContext`): the triggers of a `@defer` or of a `@hydrate` not written yet in the same list,
 * `when` and `prefetch`, or the parameters of a `@placeholder` or of a `@loading`, as snippets replacing the name
 * written so far, the value of `timer`, `minimum` and `after` to fill. After `when` and `prefetch` the completions are
 * proposed again, for the expression and for the trigger following them.
 *
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param registry - The compiler extensions of the project, which the blocks and the elements they add are read with.
 * @returns The completions, `undefined` if the offset is not on the name of a trigger or of a parameter.
 */
export function getTemplateTriggerCompletions(source: string, offset: number, registry?: ExtensionRegistry): TemplateCompletion[] | undefined {
  const context = getTriggerContext(source, offset, registry);
  if (!context) {
    return undefined;
  }

  const { names, span } = context;
  return names.map((name, index): TemplateCompletion => ({
    name,
    kind: ScriptElementKind.keyword,
    sortText: String(index),
    replacementSpan: span,
    snippet: TRIGGER_SNIPPETS[name] ?? name,
    retrigger: RETRIGGERING_TRIGGERS.has(name)
  }));
}

/**
 * Proposes what a style binding is being written with at an offset of a template, while it doesn't compile too: after
 * `style.`, the CSS properties (see `getCssProperties`); after `style.name.`, the units of CSS, but for a custom
 * property, which takes none.
 *
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param registry - The compiler extensions of the project, which the blocks and the elements they add are read with.
 * @returns The completions, `undefined` if the offset is not on the name of a style binding of an element.
 */
export function getTemplateStyleCompletions(source: string, offset: number, registry?: ExtensionRegistry): TemplateCompletion[] | undefined {
  const context = getBindingContext(source, offset, registry);
  if (context?.kind !== 'attribute' || context.directive !== undefined) {
    return undefined;
  }

  const match = STYLE_BINDING_RE.exec(source.slice(context.span.start, offset));
  if (!match) {
    return undefined;
  }

  const [, property, unit] = match;
  if (unit === undefined) {
    const span = { start: offset - property.length, end: offset };
    return getCssProperties().map((name): TemplateCompletion => ({ name, kind: ScriptElementKind.memberVariableElement, sortText: '0', replacementSpan: span }));
  }

  if (property.startsWith('--')) {
    return [];
  }

  const span = { start: offset - unit.length, end: offset };
  return [...CSS_UNITS].map((name): TemplateCompletion => ({ name, kind: ScriptElementKind.keyword, sortText: '0', replacementSpan: span }));
}

/**
 * Proposes what the name of a key event is being written with at an offset of a template, while it doesn't compile
 * too: after `(keydown.` or `(keyup.`, and after each modifier, the modifiers it doesn't name yet, `code` and the keys
 * most listened to; after `code.`, the modifiers alone, since the codes of the keys are written as the browser names them
 * (see `parseKeyEvent` of `@xaendar/internals`).
 *
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param registry - The compiler extensions of the project, which the blocks and the elements they add are read with.
 * @returns The completions, `undefined` if the offset is not on the name of a key event.
 */
export function getTemplateKeyEventCompletions(source: string, offset: number, registry?: ExtensionRegistry): TemplateCompletion[] | undefined {
  const context = getBindingContext(source, offset, registry);
  if (context?.kind !== 'event') {
    return undefined;
  }

  const match = KEY_EVENT_RE.exec(source.slice(context.span.start, offset));
  if (!match) {
    return undefined;
  }

  const written = match[1].toLowerCase().split('.');
  const key = match[2];
  const span = { start: offset - key.length, end: offset };
  const modifiers = Object.keys(KEY_MODIFIERS).filter(modifier => !written.includes(modifier));
  const parts = written.includes('code') ? modifiers : modifiers.concat('code');
  const completions = parts.map((name): TemplateCompletion => ({ name, kind: ScriptElementKind.keyword, sortText: '1', replacementSpan: span }));
  return written.includes('code') ? completions : COMMON_KEYS.map((name): TemplateCompletion => ({ name, kind: ScriptElementKind.constElement, sortText: '0', replacementSpan: span })).concat(completions);
}

/**
 * Proposes the bindings of a component or directive at an offset of a template where the name of an attribute or
 * event is being written, read from the source itself, so that they are proposed while the template doesn't compile:
 * - on the name of an attribute: the inputs of the component, or of the directive whose parentheses hold it, then its
 *   models as two-way bindings (`[(value)]`), then its events, between parentheses, the events of change of the models
 *   (`valueChange`) included;
 * - on the name of an event, after its `(`: the events;
 * - on the name of a two-way binding, after its `[(`: the models.
 *
 * A model is an input whose event of change (its name followed by `Change`) the component or directive dispatches: one
 * declared with `@Model`, or an input and an event declared with `@Property` and `@Event`.
 *
 * @param metadatas - The metadata of the components and directives imported by the template.
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param registry - The compiler extensions of the project, which the blocks and the elements they add are read with.
 * @param templatePath - The path of the template, which the extensions are told.
 * @param report - Told of the errors the extensions throw, which are skipped.
 * @returns The completions, only the ones of the extensions on an element that is not an imported component, `undefined`
 *   if the offset is not on the name of an attribute or event.
 */
export function getTemplateBindingCompletions(metadatas: readonly ComponentOrDirectiveMetadata[], source: string, offset: number, registry?: ExtensionRegistry, templatePath = '', report?: ExtensionErrorReporter): TemplateCompletion[] | undefined {
  const context = getBindingContext(source, offset, registry);
  if (!context) {
    return undefined;
  }

  const { kind, tagName, is, directive, span } = context;
  // The attributes the extensions reserve go on any element: after the ones of the component, which come first
  const reserved = kind === 'attribute' && directive === undefined && registry && !registry.isEmpty ? getExtensionAttributeCompletions({ templatePath, source, offset, tagName, attributes: getTagAttributes(source, offset, registry), span, registry }, report) : [];
  // A customized built-in element is the component its `is` names
  const selector = is ?? tagName;
  const owner = metadatas.find(metadata => directive === undefined
    ? metadata.type === 'component' && metadata.selector === selector
    : metadata.type === 'directive' && metadata.selector === directive);
  if (!owner) {
    return reserved;
  }

  const models = Array.from(owner.properties.keys()).filter(name => owner.events.has(toModelChangeEvent(name)));
  if (kind === 'twoWay') {
    return models.map((name): TemplateCompletion => ({ name, kind: ScriptElementKind.memberVariableElement, sortText: '0', replacementSpan: span }));
  }

  const events = [...owner.events.keys()].map((name): TemplateCompletion => ({ name: kind === 'event' ? name : `(${name})`, kind: 'event', sortText: '1', replacementSpan: span }));
  if (kind === 'event') {
    return events;
  }

  const properties = [...owner.properties.keys()].map((name): TemplateCompletion => ({ name, kind: ScriptElementKind.memberVariableElement, sortText: '0', replacementSpan: span }));
  const twoWayBindings = models.map((name): TemplateCompletion => ({ name: `[(${name})]`, kind: ScriptElementKind.memberVariableElement, sortText: '0', replacementSpan: span }));
  return properties.concat(twoWayBindings, events, reserved);
}

/**
 * Proposes the bindings of a component or directive like {@link getTemplateBindingCompletions}, reading the
 * components and directives from the `@import` statements of the current source instead of an analysis, so that they are
 * proposed while the template doesn't compile, and even if it never did.
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param registry - The compiler extensions of the project, which the blocks and the elements they add are read with.
 * @param report - Told of the errors the extensions throw, which are skipped.
 * @returns The completions, only the ones of the extensions on an element that is not an imported component, `undefined`
 *   if the offset is not on the name of an attribute or event.
 */
export async function getTemplateSourceBindingCompletions(templatePath: string, source: string, offset: number, registry?: ExtensionRegistry, report?: ExtensionErrorReporter): Promise<TemplateCompletion[] | undefined> {
  // The imports are only resolved on the name of a binding
  if (!getBindingContext(source, offset, registry)) {
    return undefined;
  }

  return getTemplateBindingCompletions(await resolveTemplateImports(templatePath, source), source, offset, registry, templatePath, report);
}

/**
 * Proposes what the extensions of the compiler know of the value of the attribute being written between double quotes at
 * an offset of a template (see `ExtensionEditor.attributes`): the syntax of the value of an attribute they reserve, the
 * keys it takes.
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param registry - The compiler extensions of the project.
 * @param report - Told of the errors the extensions throw, which are skipped.
 * @returns The completions, `undefined` if the offset is not in the value of an attribute of an opening tag (the one of a
 *   directive has its own, see {@link getTemplateDirectiveValueCompletions}), or no extension proposes anything there.
 */
export function getTemplateAttributeValueCompletions(templatePath: string, source: string, offset: number, registry?: ExtensionRegistry, report?: ExtensionErrorReporter): TemplateCompletion[] | undefined {
  if (!registry || registry.isEmpty) {
    return undefined;
  }

  const context = getAttributeValueContext(source, offset, registry);
  if (!context || context.directive !== undefined) {
    return undefined;
  }

  const { tagName, attribute, span } = context;
  const completions = getExtensionAttributeCompletions({ templatePath, source, offset, tagName, attributes: getTagAttributes(source, offset, registry), attribute, span, registry }, report);
  return completions.length ? completions : undefined;
}

/**
 * Proposes what the extensions of the compiler know of the value of the argument of a directive being written at an offset of
 * a template, between its double quotes or in a string of its expression (see `ExtensionDirectiveEditor.complete`). The
 * directive is the one the `@import` statements of the current source give its selector, read while the template does not
 * compile.
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param registry - The compiler extensions of the project.
 * @param report - Told of the errors the extensions throw, which are skipped.
 * @returns The completions, `undefined` if the offset is not in such a value, or no extension proposes anything there.
 */
export async function getTemplateDirectiveValueCompletions(templatePath: string, source: string, offset: number, registry?: ExtensionRegistry, report?: ExtensionErrorReporter): Promise<TemplateCompletion[] | undefined> {
  // Nothing is read for the extensions that know no directive
  const context = registry?.directives.size ? getAttributeValueContext(source, offset, registry) : undefined;
  if (context?.directive === undefined) {
    return undefined;
  }

  const { tagName, attribute, span, directive: selector, quote } = context;
  const metadatas = await resolveTemplateImports(templatePath, source);
  const metadata = metadatas.find((candidate): candidate is DirectiveMetadata => candidate.type === 'directive' && candidate.selector === selector);
  const entries = metadata && findDirectiveEntries(metadata, parseImportStatements(source), registry!);
  if (!entries) {
    return undefined;
  }

  const completionContext: ExtensionDirectiveCompletionContext = { templatePath, source, offset, registry: registry!, project: getTemplateProject(templatePath), tagName, selector, argument: attribute, text: source.slice(span.start, span.end), span, quote };
  const completions = new Array<TemplateCompletion>();
  for (let i = 0; i < entries.length; i++) {
    const { extension, directive: { editor } } = entries[i];
    const complete = editor?.complete;
    addExtensionCompletions(completions, complete && callExtension(extension, 'directives.editor.complete', () => complete(completionContext), report), ScriptElementKind.string, span);
  }

  return completions.length ? completions : undefined;
}

/**
 * Asks the extensions of the compiler what they propose for the attribute being written (see `ExtensionEditor.attributes`).
 *
 * @param context - Where the attribute is being written.
 * @param report - Told of the errors the extensions throw, which are skipped.
 * @returns The completions, in the order of the extensions.
 */
function getExtensionAttributeCompletions(context: ExtensionAttributeContext, report: ExtensionErrorReporter | undefined): TemplateCompletion[] {
  const completions = new Array<TemplateCompletion>();
  const extensions = context.registry.extensions;
  for (let i = 0; i < extensions.length; i++) {
    const { name, editor } = extensions[i];
    const propose = editor?.attributes;
    addExtensionCompletions(completions, propose && callExtension(name, 'editor.attributes', () => propose(context), report), context.attribute === undefined ? ScriptElementKind.memberVariableElement : ScriptElementKind.string, context.span);
  }

  return completions;
}

/**
 * Adds what an extension proposes.
 *
 * @param completions - The completions, filled.
 * @param found - What the extension proposes, `undefined` when it proposes nothing.
 * @param kind - What the proposals are.
 * @param replacementSpan - The span of the text they replace.
 */
function addExtensionCompletions(completions: TemplateCompletion[], found: readonly ExtensionAttributeCompletion[] | undefined, kind: ScriptElementKind, replacementSpan: Span): void {
  for (let i = 0; i < (found?.length ?? 0); i++) {
    const { name, detail, insert, retrigger } = found![i];
    completions.push({ name, kind, sortText: '2', detail, replacementSpan, snippet: insert, retrigger });
  }
}

/**
 * Proposes the selectors of the components and directives where one is being written: the components after the `<` of
 * an opening tag, a customized built-in element as the tag it extends with its `is` (`button is="copy-button"`), the
 * directives after the `@@` or the `*` of a binding, the ones of the scopes the template imports by their qualified
 * selector (`legacy:acme-button`). The ones imported by the template come first,
 * read from the `@import` statements of the current source, so that they are proposed while the template doesn't
 * compile; then the ones of the project it doesn't import yet, which add their `@import` to the template when chosen.
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param registry - The compiler extensions of the project, which the blocks and the elements they add are read with.
 * @returns The completions, none when nothing is imported and the project declares nothing else, `undefined` if the
 *   offset is not on a selector.
 */
export async function getTemplateSelectorCompletions(templatePath: string, source: string, offset: number, registry?: ExtensionRegistry): Promise<TemplateCompletion[] | undefined> {
  const context = getSelectorContext(source, offset, registry);
  if (!context) {
    return undefined;
  }

  const { kind, span } = context;
  const imported = await resolveTemplateImports(templatePath, source);
  const importedSelectors = new Set<string>();
  const completions = new Array<TemplateCompletion>();
  for (let i = 0; i < imported.length; i++) {
    const { type, selector, scope, className } = imported[i];
    if (type === kind) {
      importedSelectors.add(selector);
      const name = toSelectorCompletion(imported[i]);
      // The ones of a scope tell the class they are, as another version may hold the same name globally
      completions.push(scope ? { name, kind, detail: `${className} - scope ${scope.name}`, sortText: '0', replacementSpan: span } : { name, kind, sortText: '0', replacementSpan: span });
    }
  }

  const candidates = await resolveImportCandidates(templatePath);
  if (candidates) {
    const templateDir = dirname(templatePath);
    // The names the statements declare: a class named like one of them is imported under another name
    const locals = new Set(parseImportStatements(source).flatMap(({ specifiers }) => specifiers.map(({ local }) => local)));
    for (let i = 0; i < candidates.length; i++) {
      const { fileName, metadata } = candidates[i];
      const { type, selector, className } = metadata;
      if (type === kind && !importedSelectors.has(selector)) {
        const path = toModulePath(templateDir, fileName);
        completions.push({ name: toSelectorCompletion(metadata), kind, detail: `${className} - ${path}`, sortText: '1', replacementSpan: span, additionalEdits: [getImportInsertion(source, path, toImportedName(className, locals))] });
      }
    }
  }

  return completions;
}

/**
 * Writes how a template imports a class: by its name, or under the first name its name followed by a number gives that
 * the statements of the template do not declare, when they declare its name already (`Child as Child2`): a template
 * declares a name once, and a tag finds its class by its selector, whatever its name.
 *
 * @param className - The name of the class.
 * @param locals - The names the `@import` statements of the template declare.
 * @returns The symbol to import.
 */
function toImportedName(className: string, locals: ReadonlySet<string>): string {
  if (!locals.has(className)) {
    return className;
  }

  let index = 2;
  while (locals.has(`${className}${index}`)) {
    index++;
  }

  return `${className} as ${className}${index}`;
}

/**
 * Proposes the names of the templates a component reads from its content (`@Query.contentTemplate`) on a `<template>`
 * written among the children of its element, while the template doesn't compile too: each one as a snippet with the
 * parentheses of its parameters.
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param registry - The compiler extensions of the project, which the blocks and the elements they add are read with.
 * @returns The completions, `undefined` if the offset is not on the name of a `<template>` inside the element of a
 *   component reading templates from its content.
 */
export async function getTemplateContentTemplateCompletions(templatePath: string, source: string, offset: number, registry?: ExtensionRegistry): Promise<TemplateCompletion[] | undefined> {
  const context = getContentTemplateContext(source, offset, registry);
  if (!context) {
    return undefined;
  }

  const selector = context.is ?? context.tagName;
  const component = (await resolveTemplateImports(templatePath, source)).find(metadata => metadata.type === 'component' && metadata.selector === selector);
  const contentTemplates = component?.type === 'component' ? component.contentTemplates : undefined;
  if (!contentTemplates?.size) {
    return undefined;
  }

  const completions = new Array<TemplateCompletion>();
  for (const [name, { kind }] of contentTemplates) {
    completions.push({ name, kind: ScriptElementKind.memberVariableElement, detail: CONTENT_TEMPLATE_DETAILS[kind], sortText: '0', replacementSpan: context.span, snippet: `${name}($1)$0` });
  }

  return completions;
}

/**
 * Proposes the names of the parts of a component in the static value of an `exportparts` written on it, while the
 * template doesn't compile too: the parts the component exposes (see `getComponentParts`), but the ones the value lists
 * already, on the name of the part an entry forwards, before its colon, not on the name it forwards the part by.
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @param registry - The compiler extensions of the project, which the blocks and the elements they add are read with.
 * @returns The completions, `undefined` if the offset is not in the value of an `exportparts` of a component whose
 *   parts are known.
 */
export async function getTemplateExportPartsCompletions(templatePath: string, source: string, offset: number, registry?: ExtensionRegistry): Promise<TemplateCompletion[] | undefined> {
  const before = source.slice(0, offset);
  const match = EXPORT_PARTS_RE.exec(before);
  if (!match) {
    return undefined;
  }

  const value = match[3];
  const nameEnd = match.index + match[0].indexOf(match[1]) + match[1].length;
  const context = getBindingContext(source, nameEnd, registry);
  if (context?.kind !== 'attribute' || context.directive !== undefined || source.slice(context.span.start, nameEnd) !== match[1]) {
    return undefined;
  }

  const entry = value.slice(value.lastIndexOf(',') + 1);
  if (entry.includes(':')) {
    return undefined;
  }

  const selector = context.is ?? context.tagName;
  const component = (await resolveTemplateImports(templatePath, source)).find(metadata => metadata.type === 'component' && metadata.selector === selector);
  const parts = component && getComponentParts(component, undefined, registry);
  if (!parts) {
    return undefined;
  }

  const listed = new Set(parseExportParts(value, 0).map(({ inner }) => inner));
  const written = entry.trimStart();
  const span = { start: offset - written.length, end: offset };
  return parts.names.filter(name => !listed.has(name) || name === written).map((name): TemplateCompletion => ({ name, kind: ScriptElementKind.memberVariableElement, sortText: '0', replacementSpan: span }));
}

/**
 * Writes what a selector completion inserts: the selector, or the tag a customized built-in element extends with its
 * selector as `is`.
 *
 * @param metadata - The metadata of the component or directive.
 * @returns The text of the completion.
 */
function toSelectorCompletion(metadata: DeclarationSummary): string {
  return metadata.type === 'component' && metadata.extends ? `${metadata.extends} is="${metadata.selector}"` : metadata.selector;
}

/**
 * Proposes what a module exports where a symbol is being written between the braces of an `@import` statement, the
 * ones the statement already imports excluded: its components and directives first, with their selector, then its
 * other exports (functions, constants, enums, classes, types), the default one as `default as …`. The names starting
 * with `_` of the packages of Xaendar are left out: only the compiled templates use them.
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @returns The completions, none if the module cannot be resolved, `undefined` if the offset is not on a symbol of an `@import`.
 */
export async function getTemplateImportCompletions(templatePath: string, source: string, offset: number): Promise<TemplateCompletion[] | undefined> {
  const context = getImportContext(source, offset);
  if (!context) {
    return undefined;
  }

  const { path, span, imported } = context;
  const proposed = new Set(imported);
  const completions = new Array<TemplateCompletion>();
  const metadatas = await resolveModuleMetadatas(templatePath, path);
  if (metadatas?.length) {
    for (let i = 0; i < metadatas.length; i++) {
      const { className, type, selector } = metadatas[i];
      if (!proposed.has(className)) {
        completions.push({ name: className, kind: type, detail: selector, sortText: '0', replacementSpan: span });
      }

      proposed.add(className);
    }
  }

  const exported = resolveModuleExports(templatePath, path);
  if (exported?.length) {
    for (let i = 0; i < exported.length; i++) {
      const { name, kind } = exported[i];
      const internal = name.startsWith('_') && path.startsWith('@xaendar/');
      if (!internal && !proposed.has(name)) {
        // The default export needs a name to be imported as
        completions.push(name === 'default'
          ? { name, kind, sortText: '1', replacementSpan: span, snippet: 'default as $1' }
          : { name, kind, sortText: '1', replacementSpan: span });
      }
    }
  }

  return completions;
}

/**
 * Proposes what the path of the module of an `@import` statement can continue with where one of its segments is being
 * written: `./` and `../` for the first one, the modules and the directories of the directory written so far for the
 * next ones. Only relative paths are proposed: the names of the packages and the aliases of the project are written
 * by hand, then resolved as the TypeScript files of the project resolve them (see `resolveModule`).
 *
 * @param templatePath - The path of the template.
 * @param source - The current source of the template.
 * @param offset - The offset in the template.
 * @returns The completions, `undefined` if the offset is not in the path of an `@import`.
 */
export function getTemplateImportPathCompletions(templatePath: string, source: string, offset: number): TemplateCompletion[] | undefined {
  const context = getImportPathContext(source, offset);
  if (!context) {
    return undefined;
  }

  const { directory, span } = context;
  if (directory === '') {
    return ['./', '../'].map((name): TemplateCompletion => ({ name, kind: ScriptElementKind.directory, sortText: '0', replacementSpan: span }));
  }

  if (!directory.startsWith('.')) {
    return [];
  }

  return listModuleEntries(resolvePosixPath(dirname(templatePath), directory)).map(({ name, isDirectory }): TemplateCompletion => ({
    name,
    kind: isDirectory ? ScriptElementKind.directory : ScriptElementKind.scriptElement,
    sortText: isDirectory ? '0' : '1',
    replacementSpan: span
  }));
}

/**
 * Converts an offset of a template into the position of the shim it is mapped onto.
 *
 * @param analysis - The analysis of the template.
 * @param offset - The offset in the template.
 * @returns The shim and the position, `undefined` if the offset is not in an expression or the shim is not in the program.
 */
function findShimPosition({ typeCheck, languageService, shimPath, bodyLineOffset }: TemplateAnalysis, offset: number): ShimPosition | undefined {
  const shimPosition = resolveShimPosition(typeCheck.mappingTable, offset);
  const shimFile = languageService.getProgram()?.getSourceFile(shimPath);
  if (shimPosition && shimFile) {
    return { shimFile, position: shimFile.getPositionOfLineAndCharacter(shimPosition.line + bodyLineOffset, shimPosition.character) };
  }
}

/**
 * Finds the names the template declares in scope at a position of its shim: the ones the type-check body declares (the
 * items of `@for` and their implicit variables, `$event`…), its internal ones (named with `$$` or `__` first) excluded.
 *
 * @param analysis - The analysis of the template.
 * @param shimPosition - The shim and the position in it.
 * @param isHandler - Whether an event calls what is written there: only what it can call is found (see {@link isCallable}).
 * @returns The names.
 */
function getTemplateNames({ languageService, bodyLineOffset }: TemplateAnalysis, { shimFile, position }: ShimPosition, isHandler: boolean): string[] {
  const checker = languageService.getProgram()!.getTypeChecker();
  const bodyStart = shimFile.getPositionOfLineAndCharacter(bodyLineOffset, 0);
  return checker.getSymbolsInScope(findNode(shimFile, position), SymbolFlags.Variable)
    .filter(symbol => isTemplateName(symbol, shimFile, bodyStart) && (!isHandler || isCallable(checker.getTypeOfSymbol(symbol))))
    .map(({ name }) => name);
}

/**
 * Finds the members of an object an event can call (see {@link isCallable}): the ones the object declares, not the ones
 * every function has (`call`, `bind`), which a signal and a method have too.
 *
 * @param checker - The type checker of the shim.
 * @param object - The object.
 * @returns The names of the members.
 */
function getCallableMembers(checker: TypeChecker, object: Expression): ReadonlySet<string> {
  // An event calls a member of an object that may be missing as well (`dialog?.close()`)
  const members = checker.getPropertiesOfType(checker.getNonNullableType(checker.getTypeAtLocation(object)));
  return new Set(members.filter(member => isCallable(checker.getTypeOfSymbol(member))).map(({ name }) => name));
}

/**
 * Tells whether an event can call a value, or a method of it: a function, or an object, as a signal, a service or an
 * element are.
 *
 * @param type - The type of the value.
 * @returns `true` unless the value can only be a primitive one, or an enum, whose members are.
 */
function isCallable(type: Type): boolean {
  return (type.isUnion() ? type.types : [type]).some(part => {
    const symbol = part.getSymbol();
    return !(part.flags & PRIMITIVE_TYPES || symbol && symbol.flags & SymbolFlags.Enum);
  });
}

/**
 * Tells whether a variable in scope in the shim is a name the template declares: declared by the type-check body, and
 * not internal (named with `$$` or `__` first), nor the constant holding the member of the component the beginning of
 * `$event` may name (`const $e = root.$e;`, see `typeCheckEvent`), which is a member, not a variable.
 *
 * @param symbol - The variable.
 * @param shimFile - The shim.
 * @param bodyStart - Where the type-check body starts in the shim.
 * @returns `true` for a name of the template.
 */
function isTemplateName({ name, valueDeclaration }: Symbol, shimFile: SourceFile, bodyStart: number): boolean {
  return valueDeclaration?.getSourceFile() === shimFile && valueDeclaration.getStart() >= bodyStart && !/^(\$\$|__)/.test(name) && !isMemberConstant(valueDeclaration, name);
}

/**
 * Tells whether a declaration of the shim is the constant holding the member of the component named like it.
 *
 * @param declaration - The declaration.
 * @param name - The name it declares.
 * @returns `true` for `const name = root.name`.
 */
function isMemberConstant(declaration: Declaration, name: string): boolean {
  return isVariableDeclaration(declaration) && declaration.initializer?.getText() === `root.${name}`;
}

/**
 * Tells where each member of the components using a template is declared, in the order the members are proposed:
 * `0` for the classes of the components (their own base classes included), `1` for `CustomElement`, `2` for the DOM
 * (the default libraries of TypeScript).
 *
 * @param analysis - The analysis of the template.
 * @param shimPosition - The shim and a position in it, anywhere in the body.
 * @returns The origin of each member, keyed by its name.
 */
function getMemberOrigins({ languageService }: TemplateAnalysis, { shimFile }: ShimPosition): Map<string, number> {
  const program = languageService.getProgram()!;
  const checker = program.getTypeChecker();
  // The shim declares `root` as the components using the template
  const root = shimFile.statements.find(isVariableStatement)!.declarationList.declarations[0];
  const properties = checker.getPropertiesOfType(checker.getTypeAtLocation(root));
  const origins = new Map<string, number>();
  for (let i = 0; i < properties.length; i++) {
    const { name, valueDeclaration } = properties[i];
    const isDom = !valueDeclaration || program.isSourceFileDefaultLibrary(valueDeclaration.getSourceFile());
    const isCustomElement = !isDom && isClassDeclaration(valueDeclaration.parent) && valueDeclaration.parent.name?.text === 'CustomElement';
    origins.set(name, isDom ? 2 : isCustomElement ? 1 : 0);
  }

  return origins;
}

/**
 * Proposes the symbols a template imports, read from the declarations importing them in the type-check code (see
 * `typeCheckImport`), with the kind of what they declare.
 *
 * @param analysis - The analysis of the template.
 * @param shimPosition - The shim and a position in it, anywhere in the body.
 * @param span - The span of the identifier being written, which the completions replace.
 * @param isHandler - Whether an event calls what is written: only what it can call is proposed (see {@link isCallable}).
 * @returns The completions, sorted with the members of the classes of the component.
 */
function getImportedSymbolCompletions({ languageService, bodyLineOffset }: TemplateAnalysis, { shimFile }: ShimPosition, span: Span, isHandler: boolean): TemplateCompletion[] {
  const checker = languageService.getProgram()!.getTypeChecker();
  const completions = new Array<TemplateCompletion>();

  for (let i = 0; i < shimFile.statements.length; i++) {
    const statement = shimFile.statements[i];
    const namedBindings = isImportDeclaration(statement) && shimFile.getLineAndCharacterOfPosition(statement.getStart(shimFile)).line >= bodyLineOffset ? statement.importClause?.namedBindings : undefined;
    if (namedBindings && isNamespaceImport(namedBindings)) {
      addImportedSymbol(completions, checker, namedBindings.name, span, isHandler);
    } else if (namedBindings) {
      for (let j = 0; j < namedBindings.elements.length; j++) {
        addImportedSymbol(completions, checker, namedBindings.elements[j].name, span, isHandler);
      }
    }
  }

  return completions;
}

/**
 * Proposes a symbol a template imports, unless it is one of the modules the types of the bindings are read through,
 * imported under names starting with `__`.
 *
 * @param completions - The completions, filled.
 * @param checker - The type checker of the shim.
 * @param name - The name the symbol is imported under.
 * @param span - The span of the identifier being written, which the completions replace.
 * @param isHandler - Whether an event calls what is written: the symbol is proposed only when it can.
 */
function addImportedSymbol(completions: TemplateCompletion[], checker: TypeChecker, name: Identifier, span: Span, isHandler: boolean): void {
  const symbol = checker.getSymbolAtLocation(name);
  if (symbol && !name.text.startsWith('__') && (!isHandler || isCallable(checker.getTypeAtLocation(name)))) {
    completions.push({ name: name.text, kind: getSymbolKind(checker, symbol), sortText: '1', replacementSpan: span });
  }
}

/**
 * Proposes the exports of the files of the project a template doesn't import yet, which add their `@import` to the
 * template when chosen: the default exports, which need a name, and the files of the components using the template excluded.
 *
 * @param analysis - The analysis of the template.
 * @param templatePath - The path of the template.
 * @param source - The current source of the template, which the `@import` is added to.
 * @param components - The files of the components using the template.
 * @param span - The span of the identifier being written, which the completions replace.
 * @param isHandler - Whether an event calls what is written: only the functions are proposed, the type of the other
 *   exports not being known.
 * @returns The completions, sorted after every other one.
 */
function getExportCompletions({ symbols, imports }: TemplateAnalysis, templatePath: string, source: string, components: ReadonlyMap<string, readonly string[]>, span: Span, isHandler: boolean): TemplateCompletion[] {
  const candidates = resolveExportCandidates(templatePath);
  if (!candidates) {
    return [];
  }

  // The names the template declares, and the exports it imports already, under any name or through a namespace
  const declared = new Set(symbols.map(({ local }) => local).concat(imports.map(({ specifier }) => specifier.local)));
  const imported = new Set(symbols.map(({ modulePath, imported: name }) => `${normalizeFileName(modulePath)}#${name}`));
  const owners = new Set(Array.from(components.keys(), normalizeFileName));
  const templateDir = dirname(templatePath);
  const completions = new Array<TemplateCompletion>();
  for (let i = 0; i < candidates.length; i++) {
    const { fileName, name, kind } = candidates[i];
    const key = normalizeFileName(fileName);
    const isImported = imported.has(`${key}#${name}`) || imported.has(`${key}#*`);
    if (name !== 'default' && !declared.has(name) && !isImported && !owners.has(key) && (!isHandler || kind === ScriptElementKind.functionElement)) {
      const path = toModulePath(templateDir, fileName);
      completions.push({ name, kind, detail: path, sortText: '9', replacementSpan: span, additionalEdits: [getImportInsertion(source, path, name)] });
    }
  }

  return completions;
}

/**
 * Returns the sort text of a member of the components using a template: the members of the classes of the components
 * first, then the ones of `CustomElement`, then the ones of the DOM; of each of them, the fields first, or the methods on
 * the method an event calls. The variables of the template come before all of them (sorted from `0000`), or after the
 * methods of the component an event calls (from `1000`).
 *
 * @param origin - Where the member is declared (see {@link getMemberOrigins}).
 * @param isFirst - Whether the member comes before the other ones declared there: a field, or a method an event calls.
 * @returns The sort text, from `1` to `6`.
 */
function getMemberSortText(origin: number, isFirst: boolean): string {
  return String(origin * 2 + (isFirst ? 1 : 2));
}

/**
 * Finds the innermost node containing a position, its end included.
 *
 * @param node - The node to search in.
 * @param position - The position.
 * @returns The innermost node containing the position, `node` itself if none of its children does.
 */
function findNode(node: Node, position: number): Node {
  return forEachChild(node, child => (child.getStart() <= position && position <= child.getEnd() ? findNode(child, position) : undefined)) ?? node;
}
