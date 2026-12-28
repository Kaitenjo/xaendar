import { describe, expect, it } from 'vitest';
import packageJson from '../../../package.json' with { type: 'json' };
import { I18N_EXTENSION_NAME } from './i18n-extension-name.constant';

describe('I18N_EXTENSION_NAME', () => {
  it('is the name of the package', () => {
    expect(I18N_EXTENSION_NAME).toBe(packageJson.name);
  });
});
