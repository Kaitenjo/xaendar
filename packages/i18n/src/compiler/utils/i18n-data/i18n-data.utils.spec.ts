import { describe, expect, it } from 'vitest';
import { I18N_EXTENSION_NAME } from '../../constants/i18n-extension-name.constant';
import { getI18nData } from './i18n-data.utils';

describe('getI18nData', () => {
  it('reads what the extension of the package kept on an element', () => {
    const i18n = { span: { start: 1, end: 5 } };

    expect(getI18nData({ extensions: { [I18N_EXTENSION_NAME]: { i18n }, '@acme/other': 1 } })).toEqual({ i18n });
  });

  it('gives nothing for an element the extension kept nothing on', () => {
    expect(getI18nData({})).toBeUndefined();
    expect(getI18nData({ extensions: { '@acme/other': 1 } })).toBeUndefined();
  });
});
