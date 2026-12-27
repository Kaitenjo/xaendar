import type { Diagnostic, LanguageService } from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { getShimDiagnostics } from './shim-diagnostics.utils';

describe('getShimDiagnostics', () => {
  it('leaves out the code TypeScript finds unused and the types imported as values', () => {
    const error = { code: 2339 } as Diagnostic;
    const getSemanticDiagnostics = vi.fn(() => [{ code: 6133, reportsUnnecessary: {} }, { code: 1484 }, error, { code: 1485 }] as Diagnostic[]);

    expect(getShimDiagnostics({ getSemanticDiagnostics } as unknown as LanguageService, '/shim.ts')).toEqual([error]);
    expect(getSemanticDiagnostics).toHaveBeenCalledWith('/shim.ts');
  });
});
