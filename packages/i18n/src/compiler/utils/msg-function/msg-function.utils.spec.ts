import { describe, expect, it } from 'vitest';
import { isMsgFunction } from './msg-function.utils';

describe('isMsgFunction', () => {
  it('tells the functions marking a message from the other exports', () => {
    expect(['msg', 'msgPlural'].every(isMsgFunction)).toBe(true);
    expect([undefined, 'pluralCategory'].some(isMsgFunction)).toBe(false);
  });
});
