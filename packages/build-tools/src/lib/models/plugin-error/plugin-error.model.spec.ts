import { describe, expect, it } from 'vitest';
import { XaendarPluginError } from './plugin-error.model';

describe('XaendarPluginError', () => {
  it('is an error with its own name and what is behind it', () => {
    const cause = new Error('x');
    const error = new XaendarPluginError('Cannot read it.json', { cause });

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name: 'XaendarPluginError', message: 'Cannot read it.json', cause });
  });

  it('writes as escapes the control characters of what it quotes, which the terminal would run', () => {
    expect(new XaendarPluginError('evil-ui 1.0.0 \u001b[2J').message).toBe('evil-ui 1.0.0 \\u001b[2J');
  });
});
