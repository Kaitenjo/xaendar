import { GeneratorContext, parseTemplate, type ContextCache, type IfNode } from '@xaendar/compiler';
import { describe, expect, it } from 'vitest';
import type { GenerateChildren } from '../../types/generate-children.type';
import type { ServerFunctionToProcess } from '../../types/server-function-to-process.type';
import { SERVER_RESOLVE_OPTIONS, toArrayLiteral, toBlockFunction, toStatements, writeBranch } from './server-code.utils';

const cache = {} as ContextCache;

describe('toStatements', () => {
  it('pushes the HTML and the values following each other together, merging the adjacent HTML', () => {
    expect(toStatements([{ html: '<p>' }, { html: 'a\'b' }, { value: '_escapeText(x)' }, { html: '</p>' }])).toEqual([
      'out.push(\'<p>a\\\'b\' + _escapeText(x) + \'</p>\');'
    ]);
  });

  it('writes a statement on its own lines, pushing what precedes it first', () => {
    expect(toStatements([{ value: 'a' }, { statement: 'if (x) {\n  y();\n}' }, { html: '<br>' }])).toEqual([
      'out.push(a);',
      'if (x) {',
      '  y();',
      '}',
      'out.push(\'<br>\');'
    ]);
  });

  it('writes nothing for no piece', () => {
    expect(toStatements([])).toEqual([]);
  });
});

describe('toArrayLiteral', () => {
  it('writes the lines between brackets, indented', () => {
    expect(toArrayLiteral(['a,', 'b,'])).toEqual(['[', '  a,', '  b,', ']']);
  });

  it('writes an empty array literal for no line', () => {
    expect(toArrayLiteral([])).toEqual(['[]']);
  });
});

describe('toBlockFunction', () => {
  it('describes a scope of its own rendered where the control flow is, taking the output and the context', () => {
    const node = parseTemplate('@if (x) { a }')[0] as IfNode;
    const generatorContext = new GeneratorContext(cache);

    const { fn, args } = toBlockFunction(node, 'if0', { id: 'root', tag: 'ul' }, generatorContext, false);

    expect(fn.node).toBe(node);
    expect(fn.parent).toStrictEqual({ id: 'if0', tag: 'ul', end: false });
    expect(fn.context).not.toBe(generatorContext);
    expect(args).toEqual(['out', 'parentContext']);
  });

  it('ends the content of the last block of its parent where the parent ends', () => {
    const node = parseTemplate('@if (x) { a }')[0] as IfNode;

    expect(toBlockFunction(node, 'if0', { id: 'root', tag: 'ul', end: true }, new GeneratorContext(cache), true).fn.parent).toStrictEqual({ id: 'if0', tag: 'ul', end: true });
  });
});

describe('writeBranch', () => {
  /**
   * Writes a branch holding some nodes, whose content written in place calls a function.
   */
  const write = (content: string) => {
    const node = parseTemplate(`@if (x) { ${content} }`)[0] as IfNode;
    const functions = new Map<string, ServerFunctionToProcess>();
    const generatorContext = new GeneratorContext(cache);
    const called = toBlockFunction(node, 'nested', { id: 'if0' }, generatorContext, false);
    const generateChildren: GenerateChildren = () => ({ pieces: [{ html: 'a' }, { statement: 'nested.call(this, out, context);' }], functionsToProcess: new Map([['nested', called]]) });
    return { lines: writeBranch('<!--m-->', node, 'if0', { id: 'root' }, generatorContext, generateChildren, functions, false), functions: [...functions.keys()] };
  };

  it.each(['a', '<p class="a">{ b }</p>', '@if (y) { @let n = 1; }', '<div *guard><input #inner /></div>', '@for (i of items; track i) { { i } }'])('writes in place the content declaring no name: %s', content => {
    expect(write(content)).toEqual({ lines: ['out.push(\'<!--m-->a\');', 'nested.call(this, out, context);'], functions: ['nested'] });
  });

  it.each(['@let n = 1;', '<p><input #field /></p>', '<template t()>a</template>'])('renders through a function of its own the content declaring one: %s', content => {
    expect(write(content)).toEqual({ lines: ['out.push(\'<!--m-->\');', 'if0.call(this, out, context);'], functions: ['if0'] });
  });
});

describe('SERVER_RESOLVE_OPTIONS', () => {
  it('reads the globals of the browser through globalThis', () => {
    expect(SERVER_RESOLVE_OPTIONS).toEqual({ browserGlobals: 'globalThis' });
  });
});
