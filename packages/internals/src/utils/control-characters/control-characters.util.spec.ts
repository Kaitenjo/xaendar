import { describe, expect, it } from 'vitest';
import { escapeControls } from './control-characters.util';

describe('escapeControls()', () => {
  it('writes the control characters as escapes, which the terminal would run', () => {
    expect(escapeControls('a\u001b]0;title\u0007 \u009b31m\r\b\u007f')).toBe('a\\u001b]0;title\\u0007 \\u009b31m\\u000d\\u0008\\u007f');
  });

  it('keeps the tabs, the line breaks and the characters of any language', () => {
    expect(escapeControls('è 漢\tb\nc\r\nd')).toBe('è 漢\tb\nc\r\nd');
  });
});
