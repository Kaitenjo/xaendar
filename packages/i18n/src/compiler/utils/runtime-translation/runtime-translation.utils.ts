import { createRuntimeCall, toStringLiteral, type ASTNode, type ElementNode, type ExtensionNode, type ExtensionRegistry, type ExtensionWarning, type Span } from '@xaendar/compiler/extension';
import { I18N_PACKAGE_NAME } from '../../constants/i18n-package-name.constant';
import type { I18nRuntimeModeOptions } from '../../types/i18n-runtime-mode-options.type';
import type { MessageSite } from '../../types/message-site.type';
import { compileMessage } from '../compiled-catalog/compiled-catalog.utils';
import { findMarkedAttribute } from '../message-extraction/message-extraction.utils';
import { getMessageName } from '../message-names/message-names.utils';
import { parseMessage } from '../message-parser/message-parser.utils';
import { trackMessageRefs } from '../message-refs/message-refs.utils';
import { buildRuntimeNode, buildStaticNodes, translateText } from '../runtime-nodes/runtime-nodes.utils';
import { checkTranslations } from '../translation-lookup/translation-lookup.utils';

/**
 * The function of the main entry giving the text of a message of a template in the locale of the application.
 */
const TRANSLATE = { module: I18N_PACKAGE_NAME, name: '_translate' } as const;

/**
 * Compiles the messages of a template for a build holding every locale (`mode: 'runtime'`): each is checked against every
 * catalog, and
 *
 * - the static value of an attribute marked with `i18n.<attribute>` becomes the call of `_translate`, which gives the text
 *   of the catalog of the `locale` signal, or the one the template writes: a binding, on both sides, which changes the
 *   attribute in place when the locale changes, and so does the template literal one is bound to, given its values. A URL, checked here, is written as a build in one locale does, whatever
 *   the origins the application trusts;
 * - the content of an element marked with `i18n`, a `@plural` and a `@select` become a node following the `locale` signal
 *   (see `buildRuntimeNode`): an interpolation for a text, else a `@for` over the parts of the message, which keeps the
 *   elements and moves them where the language writes them. The elements every catalog leaves in their places stay the ones of
 *   the template, with an interpolation for each text around and inside them (see `buildStaticNodes`).
 *
 * The code calls each message by its name in the build (see `getMessageName`).
 *
 * @param ast - The nodes of the template, which are changed.
 * @param sites - The messages of the template (see `collectMessageSites`).
 * @param options - The options of the build.
 * @param report - Reports a warning, with the span of the message.
 * @param registry - The extensions the template was parsed with.
 * @throws If a message misses a translation with `missing: 'error'`, a translation is not valid, naming the locale, or the
 *   element ref of an element of a message is read out of it.
 */
export function translateAtRuntime(ast: readonly ASTNode[], sites: readonly MessageSite[], options: I18nRuntimeModeOptions, report: (warning: ExtensionWarning) => void, registry: ExtensionRegistry): void {
  const assertRefs = trackMessageRefs(ast, sites, registry);
  for (let i = 0; i < sites.length; i++) {
    const { message, owner } = sites[i];
    const translations = checkTranslations(message, options, 'template', report, message.kind === 'attribute' ? (owner as ElementNode).tagName : undefined);
    const id = getMessageName(message.id, options.names);
    const site = { ...sites[i], message: { ...message, id } };
    if (message.kind === 'attribute') {
      const attribute = findMarkedAttribute(owner as ElementNode, message.attribute!);
      if (typeof attribute.value !== 'string') {
        // The value an application binds, not the static text of the attribute: the call stands for no text an input converts
        const parsed = parseMessage(site.source);
        attribute.value = translateText(id, compileMessage(parsed, id), parsed, site.nodes, attribute.span);
        continue;
      }

      // The text as the template writes it, which the page shows without a translation
      const call = createRuntimeCall(TRANSLATE, [toStringLiteral(id), toStringLiteral(attribute.value)], attribute.span);
      // The URLs of the catalogs are checked above, against the one of the template: only the ones of catalogs the build does not know are left to the runtime
      attribute.value = { ...call, replacesText: true, ...options.catalogs && { checkedUrl: true } };
    } else if (message.kind === 'text') {
      const element = owner as ElementNode;
      const { children } = element;
      const span = { start: children[0].span.start, end: children[children.length - 1].span.end };
      // Without the catalogs nothing tells where the languages write the elements
      element.children = (options.catalogs && buildStaticNodes(site, translations, span)) ?? [buildRuntimeNode(site, translations, span, registry)];
    } else {
      replaceNode(owner as ExtensionNode, buildRuntimeNode(site, translations, owner.span, registry));
    }
  }

  assertRefs();
}

/**
 * Puts a node in the place of another one, wherever the template holds it.
 *
 * @param node - The node replaced: it becomes the other one.
 * @param replacement - The node to put there.
 */
function replaceNode(node: ExtensionNode, replacement: ASTNode): void {
  const keys = Object.keys(node) as Array<keyof ExtensionNode>;
  for (let i = 0; i < keys.length; i++) {
    delete node[keys[i]];
  }

  Object.assign(node, replacement);
}
