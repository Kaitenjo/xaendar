import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@xaendar/language-core', () => ({
  getImportConflictDiagnostics: vi.fn(),
  getBindingDiagnostics: vi.fn(),
  getShimDiagnostics: vi.fn((languageService: LanguageService, shimPath: string) => languageService.getSemanticDiagnostics(shimPath))
}));

vi.mock('../../plugin/plugin-utils/plugin.utils', () => ({
  describeDiagnostic: vi.fn((_source: string, diagnostic: string) => `described ${diagnostic}`),
  describeEventCheckDiagnostic: vi.fn((_source: string, diagnostic: string) => diagnostic.startsWith('event') ? `warning ${diagnostic}` : undefined),
  describeTemplateWarning: vi.fn((_source: string, { message }: { message: string }) => `at ${message}`),
  locateDiagnostic: vi.fn((diagnostic: string) => diagnostic === 'error-in' ? { start: 3, end: 4 } : undefined)
}));

import { getBindingDiagnostics, getImportConflictDiagnostics } from '@xaendar/language-core';
import { DiagnosticCategory, type LanguageService } from 'typescript';
import { createRegistry, type ExtensionDirectiveCheckFunction } from '@xaendar/compiler';
import type { TemplateTypeCheck } from '../../types/template-type-check.type';
import { describeDiagnostic, describeEventCheckDiagnostic } from '../../plugin/plugin-utils/plugin.utils';
import { reportTemplateDiagnostics } from './template-type-check.utils';

/**
 * The type-check of the template of a fixture component.
 */
const CHECK: TemplateTypeCheck = {
  componentPath: '/src/foo.xd.component.ts',
  templatePath: '/src/foo.xd.component.html',
  templateSource: '<p>{ x }</p>',
  shimPath: '/src/foo.xd.component.ts.__typecheck__.ts',
  bodyLineOffset: 3,
  typeCheck: { text: '', mappingTable: new Map() }
};

/**
 * Builds a language service whose shim reports some diagnostics.
 *
 * @param diagnostics - The diagnostics, named for the test.
 * @returns The language service.
 */
const languageServiceWith = (...diagnostics: string[]) => ({ getSemanticDiagnostics: vi.fn(() => diagnostics), getProgram: () => ({ getTypeChecker: () => undefined }) }) as unknown as LanguageService;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getImportConflictDiagnostics).mockReturnValue(undefined);
  vi.mocked(getBindingDiagnostics).mockReturnValue(undefined);
});

describe('reportTemplateDiagnostics', () => {
  it('reports nothing for a template without diagnostics', () => {
    const warn = vi.fn();
    const state = { logError: vi.fn() };
    const languageService = languageServiceWith();

    expect(reportTemplateDiagnostics(warn, state, languageService, CHECK)).toBeUndefined();
    expect(languageService.getSemanticDiagnostics).toHaveBeenCalledWith(CHECK.shimPath);
    expect(getImportConflictDiagnostics).toHaveBeenCalledWith(languageService, CHECK.shimPath, 3);
    expect(getBindingDiagnostics).toHaveBeenCalledWith(languageService, CHECK.shimPath, 3, CHECK.typeCheck);
    expect(warn).not.toHaveBeenCalled();
    expect(state.logError).not.toHaveBeenCalled();
  });

  it('warns about the events the elements do not declare, without failing', () => {
    const warn = vi.fn();
    const state = { logError: vi.fn() };

    expect(reportTemplateDiagnostics(warn, state, languageServiceWith('event-1'), CHECK)).toBeUndefined();
    expect(warn).toHaveBeenCalledWith('/src/foo.xd.component.html\nwarning event-1');
  });

  it('warns about the diagnostics that are warnings, as a listener doing nothing', () => {
    const warn = vi.fn();
    const state = { logError: vi.fn() };
    vi.mocked(describeDiagnostic).mockReturnValueOnce('idle');
    vi.mocked(describeEventCheckDiagnostic).mockReturnValueOnce(undefined);
    vi.mocked(getBindingDiagnostics).mockReturnValue([{ category: DiagnosticCategory.Warning } as never]);

    expect(reportTemplateDiagnostics(warn, state, languageServiceWith(), CHECK)).toBeUndefined();
    expect(warn).toHaveBeenCalledWith('/src/foo.xd.component.html\nidle');
    expect(state.logError).not.toHaveBeenCalled();
  });

  it('logs every other diagnostic, the import conflicts and the values left uncalled, as errors', () => {
    const warn = vi.fn();
    const state = { logError: vi.fn() };
    vi.mocked(getImportConflictDiagnostics).mockReturnValue(['conflict' as never]);
    vi.mocked(getBindingDiagnostics).mockReturnValue(['uncalled' as never]);

    const errors = ['[TypeChecker] Failed to compile template - /src/foo.xd.component.html\ndescribed error-1', '[TypeChecker] Failed to compile template - /src/foo.xd.component.html\ndescribed conflict', '[TypeChecker] Failed to compile template - /src/foo.xd.component.html\ndescribed uncalled'];

    expect(reportTemplateDiagnostics(warn, state, languageServiceWith('error-1', 'event-1'), CHECK)).toEqual(errors);
    expect(state.logError).toHaveBeenCalledWith('', errors[0]);
    expect(state.logError).toHaveBeenCalledWith('', errors[1]);
    expect(warn).toHaveBeenCalledOnce();
  });

  it('adds what the extensions find in the arguments of their directives, replacing the type errors on them, and what they throw', () => {
    const warn = vi.fn();
    const state = { logError: vi.fn(), extensions: { extensions: [], registry: createRegistry([]), fingerprint: '', sources: [] } };
    const program: object = { getTypeChecker: () => undefined };
    const checks: ExtensionDirectiveCheckFunction[] = [
      (_argument, { report, project, templatePath, source }) => {
        report({ message: `${templatePath} ${source} ${project.program === program}`, severity: 'warning' });
        report({ message: 'instead', severity: 'error', replacesTypeErrors: true });
      },
      () => { throw new Error('broken'); },
      () => { throw 'plain'; }
    ];
    const directiveArguments = [{ argument: { span: { start: 2, end: 5 }, valueSpan: undefined }, entries: checks.map((check, index) => ({ extension: `e${index}`, directive: { module: 'x', name: 'X', check } })) }];
    const languageService = Object.assign(languageServiceWith('error-in', 'error-out'), { getProgram: () => program });
    const prefix = '[TypeChecker] Failed to compile template - /src/foo.xd.component.html\n';

    expect(reportTemplateDiagnostics(warn, state as never, languageService as never, { ...CHECK, typeCheck: { ...CHECK.typeCheck, directiveArguments: directiveArguments as never } })).toEqual([
      `${prefix}The compiler extension "e1" failed while checking the arguments of a directive: broken`,
      `${prefix}The compiler extension "e2" failed while checking the arguments of a directive: plain`,
      `${prefix}described error-out`,
      `${prefix}at instead`
    ]);
    expect(warn).toHaveBeenCalledExactlyOnceWith('/src/foo.xd.component.html\nat /src/foo.xd.component.html <p>{ x }</p> true');
  });
});
