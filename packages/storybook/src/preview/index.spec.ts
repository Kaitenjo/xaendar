// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';

vi.mock('virtual:xaendar-component-descriptions', () => ({ default: {} }));

it('gives Storybook what renders and describes the components', async () => {
  (await import('@xaendar/signals')).loadSignals();

  const preview = await import('./index');

  expect(Object.keys(preview).sort()).toEqual(['argTypesEnhancers', 'parameters', 'render', 'renderToCanvas']);
  expect(Object.keys(preview.parameters.docs)).toEqual(['extractArgTypes', 'extractComponentDescription']);
});
