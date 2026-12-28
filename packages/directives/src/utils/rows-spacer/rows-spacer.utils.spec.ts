// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { VirtualWindow } = await import('../../models/virtual-window/virtual-window.model');
const { adoptSpacerSheet, toSpacerStyle } = await import('./rows-spacer.utils');

describe('rows spacer', () => {
  it('writes the room of the rows not rendered', () => {
    const window = new VirtualWindow(() => new Array(100).fill(0), { size: 10, overscan: 0 });
    window.show(10, 19);

    expect(toSpacerStyle(window)).toBe('overflow-anchor: none; --xd-rows-before: 100px; --xd-rows-after: 800px;');
  });

  it('adopts one stylesheet in each root holding a list, once', () => {
    const roots = [document.createElement('div'), document.createElement('div')].map(host => {
      document.body.append(host);
      return host.attachShadow({ mode: 'open' });
    });
    for (const root of roots) {
      const [first, second] = [document.createElement('ul'), document.createElement('tbody')];
      root.append(first, second);
      adoptSpacerSheet(first);
      adoptSpacerSheet(second);
    }

    expect(roots.map(root => root.adoptedStyleSheets.length)).toEqual([1, 1]);
    expect(roots[0].adoptedStyleSheets[0]).toBe(roots[1].adoptedStyleSheets[0]);
    expect(roots[0].adoptedStyleSheets[0].cssRules).toHaveLength(2);
  });
});
