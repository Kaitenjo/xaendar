// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const testing = await import('@xaendar/forms/testing');
const { formFieldHarness } = await import('./form-field.harness');
const { formHarness } = await import('./form.harness');

describe('@xaendar/forms/testing', () => {
  it('exports the harnesses of a field and of a form, and nothing else', () => {
    expect({ ...testing }).toEqual({ formFieldHarness, formHarness });
  });
});
