// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const testing = await import('@xaendar/directives/testing');
const { focusTrapHarness } = await import('./focus-trap.harness');
const { rovingFocusHarness } = await import('./roving-focus.harness');

describe('@xaendar/directives/testing', () => {
  it('exports the harnesses of @@rovingFocus and @@focusTrap, and nothing else', () => {
    expect({ ...testing }).toEqual({ focusTrapHarness, rovingFocusHarness });
  });
});
