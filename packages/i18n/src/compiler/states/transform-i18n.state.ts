import type { ElementNode, ExtensionBranchNode, ExtensionNode, ExtensionTransformFunction, Span } from '@xaendar/compiler/extension';
import type { MessageChoice } from '../types/message-choice.type';
import type { MessageNode } from '../types/message-node.type';
import type { MessageSite } from '../types/message-site.type';
import { readCatalogOptions } from '../utils/catalog-options/catalog-options.utils';
import { orderBranches } from '../utils/i18n-block/i18n-block.utils';
import { collectMessageSites, findMarkedAttribute } from '../utils/message-extraction/message-extraction.utils';
import { parseMessage } from '../utils/message-parser/message-parser.utils';
import { findPseudoTranslation } from '../utils/pseudo/pseudo.utils';
import { translateAtRuntime } from '../utils/runtime-translation/runtime-translation.utils';
import { writeTemplateLiteral } from '../utils/template-literal/template-literal.utils';
import { assertNoTemplateMsg } from '../utils/template-msg/template-msg.utils';
import { findTranslation, parseTranslation, readText } from '../utils/translation-lookup/translation-lookup.utils';
import { buildTranslationNodes } from '../utils/translation-nodes/translation-nodes.utils';

/**
 * Writes the messages of a template as a catalog translates them (the `transform` function of the extension, which runs
 * for a compilation that gives the extension its options, see `I18nCatalogOptions`): the code both generators write is the
 * one of the template as if it had been written in the language of the catalog.
 *
 * - the content of an element marked with `i18n` is replaced by what its translation is: the texts, the interpolations of
 *   the template written where the translation puts their `{name}`, and its nested elements, each with its own tag,
 *   attributes, bindings and events, where it puts their `<N>` (the content between the tags being the translation of
 *   what they held);
 * - the value of an attribute marked with `i18n.<attribute>` is replaced by its translation: a static text, or the template
 *   literal it is bound to, which writes `null` and `undefined` as an empty text, without a translation too;
 * - a `@plural` or `@select` gets the branches its translation writes (the plural categories of a language the source does
 *   not have, a branch of the source dropped), their content built as above from the placeholders of the source; every
 *   `@plural` also gets the locale, which the code selecting its branch names (`pluralCategory(value, { locale })`) instead
 *   of reading the `locale` signal, so that it is the one of the build whatever the page does.
 *
 * A message the catalog has no translation for (no id, or an empty text) keeps its text, and `missing` tells what is done:
 * `'warning'` (the default) reports it, `'ignore'` is silent, `'error'` fails. A translation `checkTranslation` finds
 * problems with always fails, naming them all. The new nodes carry the span of what they replace: the texts the one of the
 * content, a branch the one of the branch of the source it takes the place of, so the errors of the generators and the
 * code point at what the template writes.
 *
 * Without options, in a project that depends on the package alone, the template is the one written.
 * With `pseudo` each message is translated from its own text (see `toPseudoMessage`), whatever the catalog.
 *
 * With the options of a build holding every locale (`mode: 'runtime'`) the template is not translated: its messages are
 * checked against every catalog and looked up while the page runs, in the locale of the application (see
 * `translateAtRuntime`).
 *
 * @param ast - The nodes of the template, the compilation's own: they are changed, and returned.
 * @param context - The options of the extension, how to report a warning and the registry the template was parsed with.
 * @returns The nodes to generate.
 * @throws If the options are not valid, an expression reads `msg`, which marks the messages of the code, a message misses its
 *   translation with `missing: 'error'`, or a translation is not valid (the error carries the span of the `msg` or of the
 *   marker of the message).
 */
export const transformI18n: ExtensionTransformFunction = (ast, { options, report, registry }) => {
  if (options === undefined) {
    return ast;
  }

  const read = readCatalogOptions(options);
  assertNoTemplateMsg(ast, registry);
  const sites = collectMessageSites(ast, registry);
  if (read.mode === 'runtime') {
    translateAtRuntime(ast, sites, read, report, registry);
    return ast;
  }

  const { locale, catalog, missing, pseudo } = read;
  for (let i = 0; i < sites.length; i++) {
    const site = sites[i];
    const { message, owner } = site;
    if (message.kind === 'plural') {
      (owner as ExtensionNode).data.locale = locale;
    }

    const translation = pseudo
      ? findPseudoTranslation(message, getTagName(site))
      : catalog && findTranslation(message, { locale, catalog, missing }, 'template', report);
    if (translation !== undefined) {
      translate(site, translation, locale);
    } else if (message.kind === 'attribute') {
      writeAttribute(site, parseMessage(site.source));
    }
  }

  return ast;
};

/**
 * Replaces the message of a site by its translation.
 *
 * @param site - The message and what holds it.
 * @param translation - Its translation.
 * @param locale - The locale of the catalog.
 * @throws If the translation is not valid.
 */
function translate(site: MessageSite, translation: string, locale: string): void {
  const { message, owner, nodes } = site;
  const parsed = parseTranslation(message, translation, locale, getTagName(site));
  if (message.kind === 'attribute') {
    writeAttribute(site, parsed);
  } else if (message.kind === 'text') {
    const element = owner as ElementNode;
    const { children } = element;
    element.children = buildTranslationNodes(parsed, nodes, { start: children[0].span.start, end: children[children.length - 1].span.end });
  } else {
    translateBlock(owner as ExtensionNode, parsed[0] as MessageChoice, nodes);
  }
}

/**
 * Gives the tag name of the element whose attribute a message is.
 *
 * @param site - The message and what holds it.
 * @returns The tag name, `undefined` for a message that is no attribute.
 */
function getTagName({ message, owner }: MessageSite): string | undefined {
  return message.kind === 'attribute' ? (owner as ElementNode).tagName : undefined;
}

/**
 * Gives a marked attribute the value its message is.
 *
 * @param site - The message and what holds it.
 * @param parts - The parts of the message, or of its translation.
 */
function writeAttribute({ message, owner, nodes }: MessageSite, parts: readonly MessageNode[]): void {
  const attribute = findMarkedAttribute(owner as ElementNode, message.attribute!);
  // A static value holds no placeholder, so neither does its translation
  attribute.value = typeof attribute.value === 'string' ? readText(parts) : writeTemplateLiteral(parts, nodes, attribute.value);
}

/**
 * Gives a `@plural` or a `@select` the branches of its translation.
 *
 * @param node - The node of the block.
 * @param choice - Its translation: the plural or select of the same kind and selector.
 * @param nodes - The node of each placeholder of the message (see `MessageSite.nodes`).
 */
function translateBlock(node: ExtensionNode, choice: MessageChoice, nodes: MessageSite['nodes']): void {
  const plural = node.kind === 'plural';
  const original = orderBranches(node);
  // The required one: the span of the branches the source has no counterpart of
  const other = original.find(({ selector }) => selector === 'other')!.branch;
  node.branches = choice.branches.map(({ selector, nodes: content }): ExtensionBranchNode => {
    // The case of the same value, or the category: the translation was checked, so a label with none has the `other` of the source
    const counterpart = original.find(entry => plural && selector.startsWith('=') ? entry.value === Number(selector.slice(1)) : !plural && entry.value !== undefined ? entry.value === selector : entry.value === undefined && entry.selector === selector);
    const branch = counterpart?.branch ?? other;
    const span: Span = branch.span;
    return { kind: counterpart?.value === undefined ? selector : 'case', parameters: counterpart?.value === undefined ? [] : branch.parameters, children: buildTranslationNodes(content, nodes, span), span };
  });
}
