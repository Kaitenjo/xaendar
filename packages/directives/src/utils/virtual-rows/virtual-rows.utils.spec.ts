import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { signal } = await import('@xaendar/reactivity');
const { virtualRows } = await import('./virtual-rows.utils');

describe('virtualRows', () => {
  it('gives the items to render, the index of the first one and how many there are, following the items', () => {
    const items = signal(['a', 'b', 'c']);
    const rows = virtualRows(() => items(), { size: 10, initial: 2, overscan: 0 });
    expect([rows(), rows.start(), rows.total()]).toEqual([['a', 'b'], 0, 3]);

    rows._window.show(2, 2);
    items.set(['a', 'b', 'c', 'd']);
    expect([rows(), rows.start(), rows.total()]).toEqual([['c'], 2, 4]);
  });

  it('scrolls to a row', () => {
    const rows = virtualRows(() => ['a'], { size: 10 });
    const scroller = { scrollTo: vi.fn() };
    rows._window.attach(scroller);

    rows.scrollTo(0);
    rows.scrollTo(0, { block: 'center' });
    expect(scroller.scrollTo.mock.calls).toEqual([[0, {}], [0, { block: 'center' }]]);
  });
});
