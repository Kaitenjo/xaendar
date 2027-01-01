// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const core = await import('@xaendar/core');
const { _resolveDirective, _setInput, CustomDirective } = core;
const { ROW_LISTS } = await import('../../utils/row-list/row-list.utils');
const { virtualRows } = await import('../../utils/virtual-rows/virtual-rows.utils');
const { VirtualRowsDirective } = await import('./virtual-rows.directive');

describe('VirtualRowsDirective', () => {
  it('is the custom directive of the selector virtualRows', () => {
    expect(_resolveDirective({ selector: 'virtualRows' }, CustomDirective, undefined)).toBe(VirtualRowsDirective);
  });

  it('makes its element a long list for @@rovingFocus, until it is no longer applied', () => {
    const element = document.createElement('ul');
    const directive = new VirtualRowsDirective();
    directive[core._SET_DIRECTIVE_ELEMENT] = element;
    _setInput(undefined as never, directive, { name: 'rows', value: virtualRows(() => [1, 2], { size: 10 }) } as never);
    directive.onDestroy();
    expect(ROW_LISTS.has(element)).toBe(false);

    directive.afterRender();
    expect(ROW_LISTS.has(element)).toBe(true);
    directive.onDisconnect();
    directive.onConnect();
    expect(ROW_LISTS.has(element)).toBe(true);
    directive.onDestroy();
    expect(ROW_LISTS.has(element)).toBe(false);
  });
});
