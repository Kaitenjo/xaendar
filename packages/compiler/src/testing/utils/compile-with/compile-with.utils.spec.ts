import { describe, expect, it, vi } from 'vitest';
import { typeCheckTemplateTolerant } from '../../../compile/compile';
import type { CompilerExtension } from '../../../extension/types/compiler-extension.type';
import { TemplateError } from '../../../models/template-error/template-error.model';
import { fakeExtension } from '../../fake-extension/fake-extension.constant';
import { compileWith } from './compile-with.utils';

vi.mock('../../../compile/compile', async importOriginal => {
  const original = await importOriginal<typeof import('../../../compile/compile')>();
  return { ...original, typeCheckTemplateTolerant: vi.fn(original.typeCheckTemplateTolerant) };
});

/**
 * An extension whose block fails to generate the code of the browser the way the test says.
 */
const failing = (error: unknown): CompilerExtension => ({
  name: 'failing',
  apiVersion: 1,
  lexer: { blocks: [{ keyword: 'fail', parameters: 'none' }] },
  typeCheck: { fail: () => [] },
  clientGenerator: { fail: async () => { throw error; } },
  serverGenerator: { fail: () => undefined }
});

describe('compileWith', () => {
  it('compiles a template with the extensions: the code of the browser and the text of the type-check, no problem', async () => {
    const result = await compileWith([fakeExtension], '@shout (name()) { {loud} }', { signals: ['name'] });

    expect(result.diagnostics).toEqual([]);
    expect(result.client).toContain('_shout(root, context, null, shout0$shout);');
    expect(result.typescript).toContain('const __shout0: string = root.name();');
    expect(result.server).toBeUndefined();
  });

  it('compiles the template for the server too when given the server compiler, with the same extensions and signals', async () => {
    const server = vi.fn(async () => 'server code');

    const result = await compileWith([fakeExtension], '@bang 1;', { signals: ['a'], server });

    expect(result.server).toBe('server code');
    expect(server).toHaveBeenCalledWith('@bang 1;', expect.objectContaining({ signals: ['a'], extensions: expect.objectContaining({ isEmpty: false }) }));
  });

  it('reports a template that cannot be parsed, with where, and compiles nothing', async () => {
    const result = await compileWith([fakeExtension], '@bang x;');

    expect(result).toEqual({ diagnostics: [{ message: expect.stringContaining('@bang writes how many marks to render'), span: { start: 6, end: 7 } }] });
  });

  it('reports a node failing the type-check, with where, and generates the code anyway', async () => {
    const result = await compileWith([fakeExtension], '@shout (a, b) { }');

    expect(result.diagnostics).toEqual([{ message: expect.stringContaining('@shout takes one text'), span: { start: 11, end: 12 } }]);
    expect(result.client).toBeDefined();
  });

  it('reports the error of a stage generating the code, whatever it throws', async () => {
    const withString = await compileWith([failing('no generator today')], '@fail { }');
    const withError = await compileWith([failing(new Error('broken', { cause: 'not a span' }))], '@fail { }');

    expect(withString.client).toBeUndefined();
    expect(withString.diagnostics).toEqual([{ message: expect.stringContaining('no generator today'), span: undefined }]);
    expect(withError.diagnostics).toEqual([{ message: expect.stringContaining('broken'), span: undefined }]);
  });

  it('reports the error of the server compiler', async () => {
    const result = await compileWith([fakeExtension], '@bang 1;', { server: async () => { throw new Error('no server'); } });

    expect(result.server).toBeUndefined();
    expect(result.diagnostics).toEqual([{ message: 'no server', span: undefined }]);
  });

  it('reports what is thrown that is not an error, and the template error of a stage', async () => {
    const server = async (): Promise<string> => { throw new TemplateError('at the template', { start: 1, end: 2 }, 'detail'); };
    const withTemplateError = await compileWith([fakeExtension], '@bang 1;', { server });
    const withValue = await compileWith([fakeExtension], '@bang 1;', { server: () => Promise.reject(42) });

    expect(withTemplateError.diagnostics).toEqual([{ message: 'at the template', span: { start: 1, end: 2 } }]);
    expect(withValue.diagnostics).toEqual([{ message: '42' }]);
  });

  it('reports a type-check failing as a whole, and generates the code anyway', async () => {
    vi.mocked(typeCheckTemplateTolerant).mockRejectedValueOnce(new Error('the shim', { cause: { start: 0, end: 1 } }));

    const result = await compileWith([fakeExtension], '@bang 1;');

    expect(result.typescript).toBeUndefined();
    expect(result.client).toBeDefined();
    expect(result.diagnostics).toEqual([{ message: 'the shim', span: { start: 0, end: 1 } }]);
  });

  it('resolves no import: a template compiled alone', async () => {
    const result = await compileWith([fakeExtension], '@import { A } from \'./a\';\n<a-b></a-b>');

    expect(result.diagnostics).toContainEqual(expect.objectContaining({ message: expect.stringContaining('compileWith compiles a template alone: it resolves no import') }));
  });

  it('generates the code from what the transforms of the extensions return given their options, the type-check from the template as written', async () => {
    const transforming: CompilerExtension = {
      name: '@acme/t',
      apiVersion: 1,
      transform: (ast, { options, report }) => {
        report({ message: `options: ${JSON.stringify(options)}`, span: { start: 0, end: 1 } });
        (ast[0] as unknown as { children: unknown[] }).children = [{ type: 3, value: 'changed', span: { start: 0, end: 0 } }];
        return ast;
      }
    };
    const server = vi.fn(async () => 'server code');

    const result = await compileWith([transforming], '<p>x</p>', { server, extensionOptions: { '@acme/t': { a: 1 } } });
    const plain = await compileWith([], '<p>x</p>');

    expect(result.client).toContain('changed');
    expect(plain.client).toContain('\'x\'');
    expect((await compileWith([transforming], '<p>x</p>')).client).toContain('changed');
    expect(result.typescript).toBe(plain.typescript);
    // The warnings of the browser are the ones of the server too: they are listed once
    expect(result.diagnostics).toEqual([{ message: 'options: {"a":1}', span: { start: 0, end: 1 } }]);
    expect(server).toHaveBeenCalledWith('<p>x</p>', expect.objectContaining({ extensionOptions: { '@acme/t': { a: 1 } } }));
    expect((server.mock.calls[0] as unknown[])[1]).not.toHaveProperty('onWarning');
  });

  it('throws on an extension the registry rejects', async () => {
    await expect(compileWith([{ name: 'a', apiVersion: 2 }], '')).rejects.toThrow('Extension "a" is written for the API 2');
  });
});
