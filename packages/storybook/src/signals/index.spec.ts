import { expect, it } from 'vitest';

it('installs the global Signal as it is evaluated', async () => {
  Reflect.deleteProperty(globalThis, 'Signal');

  const { parameters } = await import('./index');

  expect(globalThis.Signal).toBeDefined();
  expect(parameters).toEqual({ renderer: 'xaendar' });
});
