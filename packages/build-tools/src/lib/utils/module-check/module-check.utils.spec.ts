import { type CompilerExtension, createRegistry, type ExtensionModuleCheckFunction } from '@xaendar/compiler';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { checkProjectModule } from './module-check.utils';

const warn = vi.fn();
const SOURCE = 'const a = 1;\nconst b = 2;\n';
const path = '/project/src/a.ts';

/**
 * The state of a project whose extensions check the modules the given ways.
 */
function state(...checks: (ExtensionModuleCheckFunction | undefined)[]): Pick<XaendarPluginState, 'extensions' | 'moduleChecks'> {
  const extensions = checks.map((checkModule, index): CompilerExtension => ({ name: `e${index}`, apiVersion: 1, checkModule }));
  return { extensions: { extensions, registry: createRegistry(extensions), fingerprint: '', sources: [], unlisted: [] } };
}

const reporting = (severity: 'error' | 'warning', message = severity as string): ExtensionModuleCheckFunction => (_module, { report }) => report({ message, severity, span: { start: 19, end: 20 } });

beforeEach(() => { warn.mockClear(); });

describe('checkProjectModule', () => {
  it('checks nothing without an extension checking the modules, or for what is no module of the project', () => {
    const check = vi.fn();

    expect(checkProjectModule({ extensions: undefined }, SOURCE, path, warn)).toBeUndefined();
    expect(checkProjectModule(state(undefined), SOURCE, path, warn)).toBeUndefined();
    expect(checkProjectModule(state(check), SOURCE, '/node_modules/x/a.js', warn)).toBeUndefined();
    expect(checkProjectModule(state(check), SOURCE, `${path}?raw`, warn)).toBeUndefined();
    expect(check).not.toHaveBeenCalled();
  });

  it('checks each version of a module once', () => {
    const check = vi.fn<ExtensionModuleCheckFunction>(reporting('warning'));
    const project = state(check);

    checkProjectModule(project, SOURCE, path, warn);
    expect(checkProjectModule(project, SOURCE, path, warn)).toBeUndefined();
    expect(check).toHaveBeenCalledOnce();
    expect(check.mock.calls[0][0]).toEqual({ code: SOURCE, fileName: path });
    expect(warn).toHaveBeenCalledExactlyOnceWith(`${path}\n[Ln 2, Col 7] - warning\n ---> b`);

    expect(checkProjectModule(project, `${SOURCE}// changed\n`, path, warn)).toBeUndefined();
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('gives the errors to each environment, with the position of the first', () => {
    const project = state(reporting('error', 'first'), reporting('error', 'second'));
    const error = { message: `${path}\n[Ln 2, Col 7] - first\n ---> b\n[Ln 2, Col 7] - second\n ---> b`, id: path, loc: { file: path, line: 2, column: 6 } };

    expect(checkProjectModule(project, SOURCE, path, warn)).toEqual(error);
    expect(checkProjectModule(project, SOURCE, path, warn)).toEqual(error);
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives what a check throws as an error naming the extension, without a position', () => {
    const project = state(() => { throw new Error('broken'); }, () => { throw 'plain'; });

    expect(checkProjectModule(project, SOURCE, path, warn)).toEqual({
      message: `${path}\nThe compiler extension "e0" failed while checking the module: broken\nThe compiler extension "e1" failed while checking the module: plain`,
      id: path,
      loc: undefined
    });
  });
});
