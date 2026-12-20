import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../../parser/parser/parser';
import type { AwaitNode } from '../../../parser/types/nodes/await-node.type';
import type { ContextCache } from '../../../types/context-cache.type';
import { GeneratorContext } from '../../context/context';
import { generateAwait } from './generate-await.state';

const cache = {} as ContextCache;

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse()[0] as AwaitNode;

describe('generateAwait', () => {
  it('generates a function per resource and its branches at their positions', async () => {
    const template = '@await (user, store.posts()) { <a #ref></a> } @error { <c #ref></c> } @loading { <b #ref></b> }';
    const context = new GeneratorContext(cache);
    const { code, functionsToProcess } = await generateAwait(parse(template), 'root', '0', context, null);

    expect(code).toEqual(['_await(root, context, null, await0$await);']);
    expect(context.constantDeclarations).toEqual([[
      'const await0$await = {',
      '  resources: [await0$resource0, await0$resource1],',
      '  update: _runAwait,',
      '  effect: 0,',
      '  branches: [{ block: await0 }, { block: loading0 }, { block: error0 }]',
      '};'
    ].join('\n')]);
    expect(context.functionDeclarations).toEqual([
      'function await0$resource0(context) {\n  return this.user;\n}',
      'function await0$resource1(context) {\n  return this.store.posts();\n}'
    ]);
    expect([...functionsToProcess!.keys()]).toEqual(['await0', 'loading0', 'error0']);
    expect([...functionsToProcess!.values()].map(({ fn, args }) => [fn.anchor, args])).toEqual([
      ['anchor', ['await0', 'parentContext', 'anchor', 'nodeStrategy']],
      ['anchor', ['loading0', 'parentContext', 'anchor', 'nodeStrategy']],
      ['anchor', ['error0', 'parentContext', 'anchor', 'nodeStrategy']]
    ]);
  });

  it('keeps the place of a @loading it lacks before its @error, and ends with the last branch it declares', async () => {
    const context = new GeneratorContext(cache);
    await generateAwait(parse('@await (user) { <a #ref></a> } @error { <c #ref></c> }'), 'root', '0', context, null);
    await generateAwait(parse('@await (user) { <a #ref></a> } @loading { <c #ref></c> }'), 'root', '1', context, null);
    await generateAwait(parse('@await (user) { <a #ref></a> }'), 'root', '2', context, null);

    expect(context.constantDeclarations.map(constant => constant.split('\n').find(member => member.includes('branches')))).toEqual([
      '  branches: [{ block: await0 }, null, { block: error0 }]',
      '  branches: [{ block: await1 }, { block: loading1 }]',
      '  branches: [{ block: await2 }]'
    ]);
  });

  it('declares the error its @error reads as a variable of a scope of its own, named in the constant', async () => {
    const context = new GeneratorContext(cache);
    const { functionsToProcess } = await generateAwait(parse('@await (user) { <a #ref></a> } @error (failure) { { failure.message } }'), 'root', '0', context, null);

    expect(context.constantDeclarations).toEqual([[
      'const await0$await = {',
      '  resources: [await0$resource0],',
      '  update: _runAwait,',
      '  effect: 0,',
      '  branches: [{ block: await0 }, null, { block: error0, variable: 5, id: 0 }]',
      '};'
    ].join('\n')]);
    const { fn, args } = functionsToProcess!.get('error0')!;
    expect(args).toEqual(['error0', 'parentContext', 'anchor', 'nodeStrategy', 'error']);
    expect(fn.precode).toBe('context[5] = error;');
    expect(fn.context.inlineBranch).toBe(false);
    expect(fn.context.idOf('failure')).toBe(0);
  });

  it('declares no error its @error does not read, rendering it inline', async () => {
    const context = new GeneratorContext(cache);
    const { functionsToProcess } = await generateAwait(parse('@await (user) { <a #ref></a> } @error (failure) { <p>down</p> }'), 'root', '0', context, null);
    context.declareLayout();

    const { fn, args } = functionsToProcess!.get('error0')!;
    expect(args).toEqual(['error0', 'parentContext', 'anchor', 'nodeStrategy']);
    expect(fn.precode).toBeUndefined();
    expect(fn.context.inlineBranch).toBe(true);
  });

  it('lists the variables of the template the resources read in the configuration', async () => {
    const context = new GeneratorContext(cache);
    context.addIdentifier('row', 'variable');
    await generateAwait(parse('@await (row.details) { <b #ref></b> }'), 'td0', '0', context, null);

    expect(context.constantDeclarations).toEqual([[
      'const td0__await0$await = {',
      '  resources: [td0__await0$resource0],',
      '  reads: _reads0,',
      '  update: _runAwait,',
      '  effect: 0,',
      '  branches: [{ block: td0__await0 }]',
      '};'
    ].join('\n')]);
    expect(context.functionDeclarations).toEqual(['function td0__await0$resource0(context) {\n  return _read(context, 0, 5).details;\n}']);
    expect(context.readsDeclarations).toEqual(['const _reads0 = [0];']);
  });

  it('forwards the anchor it is rendered before to the runtime', async () => {
    const { code } = await generateAwait(parse('@await (user) { <a></a> }'), 'if0', '0', new GeneratorContext(cache), 'anchor');

    expect(code).toEqual(['_await(if0, context, anchor, if0__await0$await);']);
  });

  it('declares the last node of its parent last, its branches forwarding no anchor', async () => {
    const context = new GeneratorContext(cache);
    const { functionsToProcess } = await generateAwait(parse('@await (user) { <a #ref></a> } @loading { <c #ref></c> }'), 'td0', '0', context, null, false, true);

    expect(context.constantDeclarations).toEqual([[
      'const td0__await0$await = {',
      '  resources: [td0__await0$resource0],',
      '  last: true,',
      '  update: _runAwait,',
      '  effect: 0,',
      '  branches: [{ block: td0__await0 }, { block: td0__loading0 }]',
      '};'
    ].join('\n')]);
    for (const { fn } of functionsToProcess!.values()) {
      expect(fn).toHaveProperty('anchor', undefined);
    }
  });
});
