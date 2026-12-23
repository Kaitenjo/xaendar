import { createRuntimeCall, toStringLiteral, type ElementNode, type ExtensionWarning } from '@xaendar/compiler/extension';
import { I18N_PACKAGE_NAME } from '../../constants/i18n-package-name.constant';
import type { I18nRuntimeModeOptions } from '../../types/i18n-runtime-mode-options.type';
import type { MessageSite } from '../../types/message-site.type';
import { findMarkedAttribute } from '../message-extraction/message-extraction.utils';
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
 *   attribute in place when the locale changes;
 * - the content of an element marked with `i18n`, a `@plural` and a `@select` are compiled as without options, with the text
 *   of the template, whatever the locale.
 *
 * @param sites - The messages of the template (see `collectMessageSites`), whose nodes are changed.
 * @param options - The options of the build.
 * @param report - Reports a warning, with the span of the message.
 * @throws If a message misses a translation with `missing: 'error'`, or a translation is not valid, naming the locale.
 */
export function translateAtRuntime(sites: readonly MessageSite[], options: I18nRuntimeModeOptions, report: (warning: ExtensionWarning) => void): void {
  for (let i = 0; i < sites.length; i++) {
    const { message, owner } = sites[i];
    checkTranslations(message, options, 'template', report);
    if (message.kind === 'attribute') {
      const attribute = findMarkedAttribute(owner as ElementNode, message.attribute!);
      // The text as the template writes it, which the page shows without a translation
      attribute.value = { ...createRuntimeCall(TRANSLATE, [toStringLiteral(message.id), toStringLiteral(attribute.value as string)], attribute.span), replacesText: true };
    }
  }
}
