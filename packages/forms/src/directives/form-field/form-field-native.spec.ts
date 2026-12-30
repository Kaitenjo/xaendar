// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';

/**
 * The modules of the fields made as components the directive loaded.
 */
const loaded = vi.hoisted(() => {
  return new Array<string>();
});

vi.mock('../form-associated/form-associated.directive', async importOriginal => {
  loaded.push('FormAssociatedDirective');
  return importOriginal();
});
vi.mock('../../models/component-field-target/component-field-target.model', async importOriginal => {
  loaded.push('ComponentFieldTarget');
  return importOriginal();
});

it('loads nothing of the fields made as components, which an application with native fields alone would download', async () => {
  (await import('@xaendar/signals')).loadSignals();
  await import('./form-field.directive');

  expect(loaded).toEqual([]);

  await import('../form-associated/form-associated.directive');

  expect(loaded).toEqual(['FormAssociatedDirective', 'ComponentFieldTarget']);
});
