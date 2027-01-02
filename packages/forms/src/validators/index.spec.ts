// @vitest-environment node
import { describe, expect, it } from 'vitest';

describe('@xaendar/forms/validators', () => {
  it('exports the validators alone, in Node with no DOM', async () => {
    expect(typeof HTMLElement).toBe('undefined');

    const entry = await import('@xaendar/forms/validators');

    expect(Object.keys(entry).sort()).toEqual(['email', 'max', 'maxLength', 'min', 'minLength', 'pattern', 'required', 'requiredTrue']);
    expect(typeof HTMLElement).toBe('undefined');
    expect(entry.email()('x')).toEqual({ typeMismatch: 'Enter a valid email address.' });
  });
});
