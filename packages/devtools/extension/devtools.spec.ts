import { expect, it, vi } from 'vitest';

it('adds the panel to the devtools of the browser', async () => {
  const create = vi.fn();
  vi.stubGlobal('chrome', { devtools: { panels: { create } } });
  await import('./devtools');
  expect(create).toHaveBeenCalledExactlyOnceWith('Xaendar', 'icon.png', 'index.html');
});
