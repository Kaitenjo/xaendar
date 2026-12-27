import type { DefinitionInfo } from 'typescript';
import { describe, expect, it } from 'vitest';
import { withoutCallSignature } from './call-signature.utils';

/**
 * Returns a definition with a name, the only part the function reads.
 */
const definition = (name: string) => ({ name }) as DefinitionInfo;

describe('withoutCallSignature', () => {
  it('leaves out the call signature, keeping the other definitions in their order', () => {
    const [first, second] = [definition('items'), definition('other')];

    expect(withoutCallSignature([first, definition('__call'), second])).toEqual([first, second]);
    expect(withoutCallSignature([first, second])).toEqual([first, second]);
  });

  it('keeps the call signature when it is the only definition', () => {
    const signature = definition('__call');

    expect(withoutCallSignature([signature])).toEqual([signature]);
    expect(withoutCallSignature([])).toEqual([]);
  });
});
