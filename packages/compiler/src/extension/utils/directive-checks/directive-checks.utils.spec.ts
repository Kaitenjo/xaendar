import * as typescript from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import type { DirectiveArgumentCheck } from '../../../type-checker/types/directive-argument-check.type';
import type { ExtensionDirectiveCheckContext } from '../../types/extension-directive-check-context.type';
import { createExtensionProject } from '../extension-project/extension-project.utils';
import { createRegistry } from '../create-registry/create-registry.utils';
import { checkDirectiveArguments, replacesTypeError } from './directive-checks.utils';

const SPAN = { start: 10, end: 20 };
const file = typescript.createSourceFile('/shim.ts', 'const root = 1;\n1 + 1;\n(root) satisfies number;\n', typescript.ScriptTarget.Latest, true);
const project = createExtensionProject(typescript, () => ({ getSourceFile: (path: string) => path === '/shim.ts' ? file : undefined }) as typescript.Program);
const context = { templatePath: '/a.html', source: '', registry: createRegistry([]), project };

/**
 * An argument with a check, written at {@link SPAN}.
 */
const argument = (check: ((context: ExtensionDirectiveCheckContext) => void) | undefined, valueSpan = false): DirectiveArgumentCheck => ({
  argument: { name: 'to', span: SPAN, valueSpan: valueSpan ? { start: 14, end: 19 } : undefined },
  entries: [{ extension: 'links', directive: { module: 'x', name: 'X', check: check && ((_argument: unknown, given: ExtensionDirectiveCheckContext) => check(given)) } }]
} as unknown as DirectiveArgumentCheck);
const mapping = (columnStart: number, original = SPAN) => ({ columnStart, columnEnd: columnStart + 1, original });

describe('checkDirectiveArguments', () => {
  it('gives nothing for a template with no argument to check, not reading the project', () => {
    const getProgram = vi.fn();

    expect(checkDirectiveArguments({ mappingTable: new Map() }, { path: '/shim.ts', bodyLineOffset: 0 }, { ...context, project: createExtensionProject(typescript, getProgram) }, vi.fn())).toBeUndefined();
    expect(getProgram).not.toHaveBeenCalled();
  });

  it('gives what the checks report, on the value of the argument unless they say where, going on after one that throws', () => {
    const onError = vi.fn();
    const report = { message: 'wrong', severity: 'error' } as const;
    const diagnostics = checkDirectiveArguments({
      mappingTable: new Map(),
      directiveArguments: [
        argument(({ report: tell }) => tell(report), true),
        argument(() => { throw 'broken'; }),
        argument(undefined),
        argument(({ report: tell }) => {
          tell(report);
          tell({ ...report, severity: 'warning', span: { start: 1, end: 2 }, replacesTypeErrors: true });
        })
      ]
    }, { path: '/shim.ts', bodyLineOffset: 0 }, context, onError);

    expect(diagnostics).toEqual([
      { extension: 'links', ...report, span: { start: 14, end: 19 } },
      { extension: 'links', ...report, span: SPAN },
      { extension: 'links', message: 'wrong', severity: 'warning', span: { start: 1, end: 2 }, replaces: SPAN }
    ]);
    expect(onError).toHaveBeenCalledExactlyOnceWith('broken', 'links', 'directives.check');
  });

  it('finds the value checked by the line mapped onto the argument, and none when nothing checks it', () => {
    const found = new Array<string | undefined>();
    const find = (mappingTable: Map<number, ReturnType<typeof mapping>[]>, path = '/shim.ts') => checkDirectiveArguments({
      mappingTable, directiveArguments: [argument(({ getValueNode }) => { found.push(getValueNode()?.getText()); })]
    }, { path, bodyLineOffset: 1 }, context, vi.fn());

    find(new Map([[0, [mapping(0), mapping(0, { start: 10, end: 11 }), mapping(0, { start: 1, end: 20 })]], [1, [mapping(8)]]]));
    find(new Map([[0, [mapping(0)]]]));
    find(new Map([[1, [mapping(8)]]]), '/other.ts');

    expect(found).toEqual(['root', undefined, undefined]);
  });
});

describe('replacesTypeError', () => {
  const diagnostic = { extension: 'links', message: 'wrong', span: SPAN, severity: 'error' } as const;

  it('replaces the errors inside the argument of a problem saying so', () => {
    expect(replacesTypeError([diagnostic, { ...diagnostic, replaces: SPAN }], { start: 12, end: 20 })).toBe(true);
    expect(replacesTypeError([{ ...diagnostic, replaces: SPAN }], { start: 9, end: 20 })).toBe(false);
    expect(replacesTypeError([{ ...diagnostic, replaces: SPAN }], { start: 12, end: 21 })).toBe(false);
    expect(replacesTypeError([diagnostic], SPAN)).toBe(false);
    expect(replacesTypeError([diagnostic], undefined)).toBe(false);
    expect(replacesTypeError(undefined, SPAN)).toBe(false);
  });
});
