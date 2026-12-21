import { describe, expect, it } from 'vitest';
import { MessageSyntaxError } from './message-syntax-error.model';

describe('MessageSyntaxError', () => {
  it('names the message, the column and what to write', () => {
    const error = new MessageSyntaxError('home.title', 4, 'a } closes no placeholder. For example, \\}');

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('MessageSyntaxError');
    expect(error.message).toBe('The message "home.title" is not valid at column 4: a } closes no placeholder. For example, \\}');
    expect(error.id).toBe('home.title');
    expect(error.column).toBe(4);
    expect(error.detail).toBe('a } closes no placeholder. For example, \\}');
  });

  it('names no message when it has no id', () => {
    expect(new MessageSyntaxError(undefined, 1, 'detail').message).toBe('The message is not valid at column 1: detail');
  });
});
