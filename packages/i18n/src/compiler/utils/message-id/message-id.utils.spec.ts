import { describe, expect, it } from 'vitest';
import { digest } from '../digest/digest.utils';
import { getMessageId } from './message-id.utils';

describe('getMessageId', () => {
  it('is the id the message names', () => {
    expect(getMessageId('Hello', 'greeting', 'home.greeting')).toBe('home.greeting');
  });

  it('is the digest of the text without a meaning', () => {
    expect(getMessageId('Hello', undefined, undefined)).toBe(digest('Hello'));
  });

  it('is the digest of the meaning, a separator and the text with one', () => {
    expect(getMessageId('Hello', 'greeting', undefined)).toBe(digest('greeting\u241FHello'));
    expect(getMessageId('Hello', 'greeting', undefined)).not.toBe(getMessageId('Hello', 'farewell', undefined));
  });
});
