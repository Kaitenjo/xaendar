import { describe, expect, it } from 'vitest';
import type { ExtensionNode } from '../../../extension-api';
import { generateServerBang } from './generate-server-bang.state';

describe('generateServerBang', () => {
  it('writes the marks as they are', () => {
    expect(generateServerBang({ data: { count: 3 } } as unknown as ExtensionNode)).toEqual({ pieces: [{ html: '!!!' }] });
  });
});
