import decorators from '@babel/plugin-proposal-decorators';
import babel from '@rolldown/plugin-babel';
import { join } from 'node:path';
import { build, type Rolldown } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import { linkDecoratorForms } from '../decorator-forms/decorator-forms.utils';
import { importDecoratorHelper } from '../decorator-helper/decorator-helper.utils';
import { createBabelPlugin } from './babel-plugin.utils';

vi.mock('@rolldown/plugin-babel', () => ({
  default: vi.fn((options: unknown) => ({ name: 'babel', options }))
}));

describe('createBabelPlugin()', () => {
  it('creates the babel plugin, and the one leaving the function applying the decorators out of the optimization of the dev server', () => {
    const [babelPlugin, helperPlugin] = createBabelPlugin() as [{ name: string }, { config: () => object }];

    expect(babelPlugin.name).toBe('babel');
    expect(helperPlugin.config()).toEqual({ optimizeDeps: { exclude: ['@xaendar/core/apply-decorators'] } });
  });

  it('configures babel with the decorators preset, which links their forms and imports the function applying them, filtered on "@"', () => {
    vi.mocked(babel).mockClear();
    createBabelPlugin();
    const babelCall = vi.mocked(babel).mock.calls[0][0] as {
      presets: [{ preset: () => { plugins: unknown[] }, rolldown: { filter: { code: string } } }]
    };
    const [presetEntry] = babelCall.presets;

    expect(presetEntry.preset()).toEqual({
      plugins: [linkDecoratorForms, [decorators, { version: '2023-11' }], importDecoratorHelper]
    });
    expect(presetEntry.rolldown.filter.code).toBe('@');
  });

  it.each(['module.mts', 'module.cts', 'module.ts'])('transpiles the decorators of %s, a TypeScript file', async name => {
    const { default: createPlugin } = await vi.importActual<{ default: typeof babel }>('@rolldown/plugin-babel');
    vi.mocked(babel).mockImplementationOnce(createPlugin);
    const file = join(import.meta.dirname, name);
    const code = 'declare const Tag: (value: Function, context: ClassDecoratorContext) => void;\n@Tag\nexport class Item { public accessor count: number = 1; }\n';

    const [{ output }] = await build({
      configFile: false,
      logLevel: 'silent',
      plugins: [createBabelPlugin(), { name: 'source', enforce: 'pre', resolveId: id => id === file ? id : undefined, load: id => id === file ? code : undefined }],
      build: { write: false, lib: { entry: file, formats: ['es'] }, rolldownOptions: { external: /apply-decorators/ } }
    }) as Rolldown.RolldownOutput[];

    expect(output[0].code).toContain('apply-decorators');
    expect(output[0].code).not.toContain('@Tag');
  });
});
