import { describe, expect, it } from 'vitest';
import { XaendarPluginError } from './plugin-error.model';

describe('XaendarPluginError', () => {
  it('is an error with its own name and what is behind it', () => {
    const cause = new Error('x');
    const error = new XaendarPluginError('Cannot read it.json', { cause });

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ name: 'XaendarPluginError', message: 'Cannot read it.json', cause });
  });
});
