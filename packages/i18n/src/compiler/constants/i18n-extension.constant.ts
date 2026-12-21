import { defineExtension, EXTENSION_API_VERSION } from '@xaendar/compiler/extension';
import { assertI18nMessage, takeI18n } from '../utils/i18n-marker/i18n-marker.utils';
import { I18N_EXTENSION_NAME } from './i18n-extension-name.constant';

/**
 * The compiler extension of `@xaendar/i18n`: it reserves the `i18n` and `i18n.<attribute>` attributes of the elements,
 * which mark the messages of a template, validates them and takes them out of the attributes, so that the code generated
 * is the one of the template without them. A project gets it by installing the package (see `xaendar.compilerExtension` in
 * its `package.json`): without it `i18n` is an ordinary attribute, and an input a component may name so.
 *
 * `extractMessages` reads the messages of the templates it parsed.
 */
export const i18nExtension = defineExtension({
  name: I18N_EXTENSION_NAME,
  apiVersion: EXTENSION_API_VERSION,
  element: { names: ['i18n'], attributes: takeI18n, content: assertI18nMessage }
});
