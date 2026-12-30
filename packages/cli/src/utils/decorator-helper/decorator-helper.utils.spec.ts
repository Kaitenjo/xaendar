import { type PluginAPI, type PluginObject, transformAsync } from '@babel/core';
import { describe, expect, it } from 'vitest';
import { importDecoratorHelper } from './decorator-helper.utils';

/**
 * Creates a Babel plugin calling, at the end of the module, each of the given helpers twice, as a transform asking Babel
 * for them does.
 *
 * @param helpers - The names of the helpers.
 * @returns The plugin.
 */
function callHelpers(helpers: string[]): (api: PluginAPI) => PluginObject {
  return ({ types: builders }) => ({
    visitor: {
      Program: {
        exit(path, state) {
          for (let i = 0; i < helpers.length * 2; i++) {
            path.pushContainer('body', builders.expressionStatement(builders.callExpression(state.file.addHelper(helpers[i % helpers.length]), [])));
          }
        }
      }
    }
  });
}

describe('importDecoratorHelper()', () => {
  it('imports the helper applying the decorators from its entry of core, once, and leaves the others in the module', async () => {
    const result = await transformAsync('export const a = 1;\n', { babelrc: false, configFile: false, plugins: [callHelpers(['applyDecs2311', 'identity']), importDecoratorHelper] });
    const code = result!.code!;

    expect(code.match(/import \{ _applyDecs2311 as _applyDecs \} from "@xaendar\/core\/apply-decorators";/g)).toHaveLength(1);
    expect(code.match(/^_applyDecs\(\);$/gm)).toHaveLength(2);
    expect(code).not.toContain('function _applyDecs');
    expect(code).toContain('function _identity(');
  });

  it('gives each module its own import, under a name it does not use', async () => {
    const transform = (code: string) => transformAsync(code, { babelrc: false, configFile: false, plugins: [callHelpers(['applyDecs2311']), importDecoratorHelper] });

    expect((await transform('const _applyDecs = 1;'))!.code).toContain('import { _applyDecs2311 as _applyDecs2 } from "@xaendar/core/apply-decorators";');
    expect((await transform('const a = 1;'))!.code).toContain('import { _applyDecs2311 as _applyDecs } from "@xaendar/core/apply-decorators";');
  });
});
