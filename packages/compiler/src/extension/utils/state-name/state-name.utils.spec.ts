import { describe, expect, it } from 'vitest';
import { getExtensionStateName } from './state-name.utils';

describe('getExtensionStateName', () => {
  it('qualifies the name of a lexer state with the name of its extension', () => {
    expect(getExtensionStateName('@acme/fake', 'bang')).toBe('@acme/fake:bang');
  });
});
