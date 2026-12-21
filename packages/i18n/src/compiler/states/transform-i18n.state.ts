import type { ElementNode, ExtensionBranchNode, ExtensionNode, ExtensionTransformFunction, Span } from '@xaendar/compiler/extension';
import type { I18nCatalogOptions } from '../types/i18n-catalog-options.type';
import type { MessageChoice } from '../types/message-choice.type';
import type { MessageSite } from '../types/message-site.type';
import { readCatalogOptions } from '../utils/catalog-options/catalog-options.utils';
import { orderBranches } from '../utils/i18n-block/i18n-block.utils';
import { collectMessageSites, findMarkedAttribute } from '../utils/message-extraction/message-extraction.utils';
import { parseMessage } from '../utils/message-parser/message-parser.utils';
import { tidyMessageText } from '../utils/message-text/message-text.utils';
import { buildTranslationNodes } from '../utils/translation-nodes/translation-nodes.utils';
import { checkTranslation } from '../utils/translation/translation.utils';

/**
 * Writes the messages of a template as a catalog translates them (the `transform` function of the extension, which runs
 * for a compilation that gives the extension its options, see `I18nCatalogOptions`): the code both generators write is the
 * one of the template as if it had been written in the language of the catalog.
 *
 * - the content of an element marked with `i18n` is replaced by what its translation is: the texts, the interpolations of
 *   the template written where the translation puts their `{name}`, and its nested elements, each with its own tag,
 *   attributes, bindings and events, where it puts their `<N>` (the content between the tags being the translation of
 *   what they held);
 * - the static value of an attribute marked with `i18n.<attribute>` is replaced by its translation;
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
 * @param ast - The nodes of the template, the compilation's own: they are changed, and returned.
 * @param context - The options of the extension, how to report a warning and the registry the template was parsed with.
 * @returns The nodes to generate.
 * @throws If the options are not valid, a message misses its translation with `missing: 'error'`, or a translation is not
 *   valid (the error carries the span of the marker of the message).
 */
export const transformI18n: ExtensionTransformFunction = (ast, { options, report, registry }) => {
  const { locale, catalog, missing = 'warning' } = readCatalogOptions(options);
  const sites = collectMessageSites(ast, registry);
  for (let i = 0; i < sites.length; i++) {
    const site = sites[i];
    const { message } = site;
    if (message.kind === 'plural') {
      (site.owner as ExtensionNode).data.locale = locale;
    }

    if (!catalog) {
      continue;
    }

    const translation = Object.hasOwn(catalog, message.id) ? catalog[message.id] : undefined;
    if (translation !== undefined && typeof translation !== 'string') {
      throw new Error(`The translation of the message "${message.id}" is a text in the catalog of "${locale}": write it as one, "${message.id}": "${message.text}"`, { cause: message.span });
    }

    if (!translation) {
      if (missing !== 'ignore') {
        const text = `No translation of the message "${message.id}" in the catalog of "${locale}": ${missing === 'error' ? '' : 'its text stays the one of the template. '}Add "${message.id}": "${message.text}" to it, translated`;
        if (missing === 'error') {
          throw new Error(text, { cause: message.span });
        }

        report({ message: text, span: message.span });
      }

      continue;
    }

    translate(site, translation, locale);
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
function translate(site: MessageSite, translation: string, locale: I18nCatalogOptions['locale']): void {
  const { message, owner, nodes } = site;
  const problems = checkTranslation(message.text, translation);
  if (problems.length) {
    const list = problems.map(({ message: problem, column }) => `- ${problem}${column === undefined ? '' : ` (column ${column})`}`).join('\n');
    throw new Error(`The translation of the message "${message.id}" in the catalog of "${locale}" is not valid:\n${list}\nThe message is: ${message.text}\nIts translation is: ${translation}`, { cause: message.span });
  }

  const parsed = parseMessage(translation, message.id);
  if (message.kind === 'attribute') {
    // The source holds no placeholder, so neither does the translation: its texts are the value
    findMarkedAttribute(owner as ElementNode, message.attribute!).value = tidyMessageText(parsed.map(node => (node as { value: string }).value).join(''));
  } else if (message.kind === 'text') {
    const element = owner as ElementNode;
    const { children } = element;
    element.children = buildTranslationNodes(parsed, nodes, { start: children[0].span.start, end: children[children.length - 1].span.end });
  } else {
    translateBlock(owner as ExtensionNode, parsed[0] as MessageChoice, nodes);
  }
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
