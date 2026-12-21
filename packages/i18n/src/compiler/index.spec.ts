import { describe, expect, it } from 'vitest';
import * as entry from './index';
import { i18nExtension } from './constants/i18n-extension.constant';

describe('@xaendar/i18n/compiler', () => {
  it('exports the extension by default, as the compiler loads it from the package', () => {
    expect(entry.default).toBe(i18nExtension);
    expect(entry.i18nExtension).toBe(i18nExtension);
  });

  it('exports what the tools reading the messages of the templates use', () => {
    expect(Object.keys(entry).sort()).toEqual(['I18N_EXTENSION_NAME', 'MessageSyntaxError', 'checkTranslation', 'default', 'extractMessages', 'findConflictingMessages', 'getI18nData', 'i18nExtension', 'parseMessage']);
  });
});
