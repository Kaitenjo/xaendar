import { type CompilerExtension, createRegistry, type ExtensionModuleCheckFunction } from '@xaendar/compiler';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { XaendarPluginState } from '../../types/xaendar-plugin-state.type';
import { checkProjectModule } from './module-check.utils';

const warn = vi.fn();
const SOURCE = 'const a = 1;\nconst b = 2;\n';
let root: string;
let path: string;

/**
 * The state of a project whose extensions check the modules the given ways.
 */
function state(...checks: (ExtensionModuleCheckFunction | undefined)[]): Pick<XaendarPluginState, 'extensions' | 'moduleChecks'> {
  const extensions = checks.map((checkModule, index): CompilerExtension => ({ name: `e${index}`, apiVersion: 1, checkModule }));
  return { extensions: { extensions, registry: createRegistry(extensions), fingerprint: '', sources: [] } };
}

const reporting = (severity: 'error' | 'warning', message = severity as string): ExtensionModuleCheckFunction => (_module, { report }) => report({ message, severity, span: { start: 19, end: 20 } });

beforeAll(() => {
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'xaendar-module-check-')));
  path = join(root, 'a.ts');
});

beforeEach(() => {
  warn.mockClear();
  writeFileSync(path, SOURCE);
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('checkProjectModule', () => {
  it('reads nothing without an extension checking the modules, or for what is no module of the project', async () => {
    const check = vi.fn();

    expect(await checkProjectModule({ extensions: undefined }, SOURCE, path, warn)).toBeUndefined();
    expect(await checkProjectModule(state(undefined), SOURCE, path, warn)).toBeUndefined();
    expect(await checkProjectModule(state(check), SOURCE, '/node_modules/x/a.js', warn)).toBeUndefined();
    expect(await checkProjectModule(state(check), SOURCE, `${path}?raw`, warn)).toBeUndefined();
    expect(check).not.toHaveBeenCalled();
  });

  it('checks the text of the file rather than the code of the hook, once for each version', async () => {
    const check = vi.fn<ExtensionModuleCheckFunction>(reporting('warning'));
    const project = state(check);

    await Promise.all([checkProjectModule(project, 'transpiled', path, warn), checkProjectModule(project, 'for the server', path, warn)]);
    expect(check).toHaveBeenCalledOnce();
    expect(check.mock.calls[0][0]).toEqual({ code: SOURCE, fileName: path });
    expect(warn).toHaveBeenCalledExactlyOnceWith(`${path}\n[Ln 2, Col 7] - warning\n ---> b`);

    writeFileSync(path, `${SOURCE}// changed\n`);
    expect(await checkProjectModule(project, 'transpiled', path, warn)).toBeUndefined();
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('checks the code of the hook of a module that is no file', async () => {
    const check = vi.fn();
    await checkProjectModule(state(check), 'made', join(root, 'made.ts'), warn);

    expect(check.mock.calls[0][0].code).toBe('made');
  });

  it('gives the errors to each environment, with the position of the first', async () => {
    const project = state(reporting('error', 'first'), reporting('error', 'second'));
    const error = { message: `${path}\n[Ln 2, Col 7] - first\n ---> b\n[Ln 2, Col 7] - second\n ---> b`, id: path, loc: { file: path, line: 2, column: 6 } };

    expect(await checkProjectModule(project, SOURCE, path, warn)).toEqual(error);
    expect(await checkProjectModule(project, SOURCE, path, warn)).toEqual(error);
    expect(warn).not.toHaveBeenCalled();
  });

  it('gives what a check throws as an error naming the extension, without a position', async () => {
    const project = state(() => { throw new Error('broken'); }, () => { throw 'plain'; });

    expect(await checkProjectModule(project, SOURCE, path, warn)).toEqual({
      message: `${path}\nThe compiler extension "e0" failed while checking the module: broken\nThe compiler extension "e1" failed while checking the module: plain`,
      id: path,
      loc: undefined
    });
  });
});
