// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { sanitizeHtml, setHtmlSanitizerOptions } from '../utils/html-sanitizer/html-sanitizer.utils';

describe('@xaendar/directives/sanitizer', () => {
  it('exports the sanitizer and its options alone, in Node with no DOM', async () => {
    expect(typeof HTMLElement).toBe('undefined');

    const sanitizer = await import('@xaendar/directives/sanitizer');

    expect({ ...sanitizer }).toEqual({ sanitizeHtml, setHtmlSanitizerOptions });
    expect(sanitizer.sanitizeHtml('<b onclick="steal()">Hi</b><script>steal()</script>')).toBe('<b>Hi</b>');
  });
});
