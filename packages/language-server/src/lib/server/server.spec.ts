import { describe, expect, it, vi } from 'vitest';
import { startLanguageServer } from './start-language-server';

vi.mock('./start-language-server', () => ({ startLanguageServer: vi.fn() }));

describe('server', () => {
  it('starts the language server once loaded', async () => {
    await import('./server');

    expect(startLanguageServer).toHaveBeenCalledTimes(1);
  });
});
