import type { _Context } from '@xaendar/core';
import { describe, expect, it, vi } from 'vitest';
import type { ServerOutput } from '../../types/server-output.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  loadSignals();
  loadServerDom();
});

const { _COMPONENT } = await import('@xaendar/core');
const { _ssrHydrate } = await import('./ssr-hydrate.util');

describe('_ssrHydrate', () => {
  it('renders the content as it is outside of a page, on the component of the scope', () => {
    const component = {};
    const context = { [_COMPONENT]: component } as unknown as _Context;
    const out: ServerOutput = [];
    const content = vi.fn(function (this: unknown, output: ServerOutput) {
      output.push('content');
    });

    _ssrHydrate(out, context, content);

    expect(out).toEqual(['content']);
    expect(content).toHaveBeenCalledExactlyOnceWith(out, context);
    expect(content.mock.contexts[0]).toBe(component);
  });
});
