import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../../parser/parser/parser';
import type { RenderNode } from '../../../parser/types/nodes/render-node.type';
import type { ContextCache } from '../../../types/context-cache.type';
import { GeneratorContext } from '../../context/context';
import { generateRender } from './generate-render.state';

const cache = {} as ContextCache;

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse()[0] as RenderNode;

/**
 * Creates a context declaring the template `row`, whose content is created in the given namespace.
 */
const withTemplate = (namespace: 'html' | 'svg' = 'html') => {
  const context = new GeneratorContext(cache);
  context.addIdentifier('row', 'template', 'template_row_0$template');
  context.addTemplate('row', namespace);
  return context;
};

describe('generateRender', () => {
  it('renders the template named by its configuration, with a function of the module computing the arguments', async () => {
    const context = withTemplate();
    context.addSignalClassField('items');
    context.addIdentifier('item', 'signal');

    expect(await generateRender(parse('@render row(item(), items().length)'), 'root', '0', context, null, false)).toEqual({
      code: ['_renderTemplate(root, context, null, render0$render);']
    });
    expect(context.constantDeclarations).toEqual(['const render0$render = { template: template_row_0$template, args: render0$args, update: _runRender, effect: 0 };']);
    expect(context.functionDeclarations).toEqual(['function render0$args(context) {\n  return [_read(context, 0, 5)(), this.items().length];\n}']);
    expect(context.readsDeclarations).toEqual([]);
  });

  it.each([
    ['item', true],
    ['$index + 1, -item, `${item}`, \'a\', undefined, null', true],
    ['item ? (item!) : [$index]', true],
    ['cell', true],
    ['item.name', false],
    ['item[0]', false],
    ['item()', false],
    ['[...item]', false],
    ['label', false],
    ['text', false],
    ['item, text()', false]
  ])('tells whether the arguments read only variables, literals and operators: %s', async (args, plain) => {
    const context = withTemplate();
    context.addIdentifier('item', 'variable');
    context.addIdentifier('$index', 'variable');
    context.addIdentifier('cell', 'template', 'template_cell_0$template');
    context.addIdentifier('text', 'signal');

    await generateRender(parse(`@render row(${args})`), 'root', '0', context, null, false);

    expect(context.constantDeclarations.join('').includes('plain: true')).toBe(plain);
  });

  it('lists the variables of the template the arguments read in the configuration', async () => {
    const context = withTemplate();
    context.addIdentifier('item', 'variable');
    context.addIdentifier('$index', 'variable');

    expect((await generateRender(parse('@render row(item, $index)'), 'div0', '1', context, null, false)).code).toEqual(['_renderTemplate(div0, context, null, div0__render1$render);']);
    expect(context.constantDeclarations).toEqual([[
      'const div0__render1$render = {',
      '  template: template_row_0$template,',
      '  args: div0__render1$args,',
      '  plain: true,',
      '  reads: _reads0,',
      '  update: _runRender,',
      '  effect: 0',
      '};'
    ].join('\n')]);
    expect(context.functionDeclarations).toEqual(['function div0__render1$args(context) {\n  return [_read(context, 0, 5), _read(context, 0, 6)];\n}']);
    expect(context.readsDeclarations).toEqual(['const _reads0 = [0, 1];']);
  });

  it('renders a template without arguments before the anchor, its configuration naming the template alone', async () => {
    const context = withTemplate();
    const { code } = await generateRender(parse('@render row()'), 'if0', '0', context, 'anchor', false);

    expect(code).toEqual(['_renderTemplate(if0, context, anchor, if0__render0$render);']);
    expect(context.constantDeclarations).toEqual(['const if0__render0$render = { template: template_row_0$template, update: _runRender, effect: 0 };']);
    expect(context.functionDeclarations).toEqual([]);
  });

  it('marks as separated an instance the server separates from the text preceding it', async () => {
    const context = withTemplate();
    const { code } = await generateRender(parse('@render row()'), 'root', '0', context, null, true);

    expect(code).toEqual(['_renderTemplate(root, context, null, render0$render);']);
    expect(context.constantDeclarations).toEqual(['const render0$render = { template: template_row_0$template, separated: true, update: _runRender, effect: 0 };']);
  });

  it('tells how many scopes up the scope declaring the template is, counting only the scopes of the runtime', async () => {
    const declaring = withTemplate();
    // A block inside an element opening a namespace, which opens no scope of the runtime
    const context = new GeneratorContext(new GeneratorContext(declaring, 'html', 'declarations'));
    await generateRender(parse('@render row()'), 'if0', '0', context, null, false);

    expect(declaring.constantDeclarations).toEqual(['const if0__render0$render = { template: template_row_0$template, depth: 1, update: _runRender, effect: 0 };']);
  });

  it('renders the template a name not referring to a template holds, a member computed by a function of the module', async () => {
    const context = new GeneratorContext(cache);
    const { code } = await generateRender(parse('@render rowTemplate(1)'), 'root', '0', context, null, false);

    expect(code).toEqual(['_renderTemplateRef(root, context, null, render0$render);']);
    expect(context.constantDeclarations).toEqual(['const render0$render = { ref: render0$ref, args: render0$args, update: _runRenderRef, effect: 0 };']);
    expect(context.functionDeclarations).toEqual(['function render0$ref(context) {\n  return this.rowTemplate;\n}', 'function render0$args(context) {\n  return [1];\n}']);
  });

  it('renders the template an expression gives, listing the variables it reads like the ones of the arguments', async () => {
    const context = withTemplate();
    context.addIdentifier('templates', 'variable');
    context.addIdentifier('item', 'variable');
    await generateRender(parse('@render templates.pick(row)(item)'), 'root', '0', context, null, false);

    expect(context.constantDeclarations).toEqual(['const render0$render = { ref: render0$ref, args: render0$args, reads: _reads0, update: _runRenderRef, effect: 0 };']);
    expect(context.functionDeclarations).toEqual([
      'function render0$ref(context) {\n  return _read(context, 0, 5).pick(_templateRef(context, 0, template_row_0$template));\n}',
      'function render0$args(context) {\n  return [_read(context, 0, 6)];\n}'
    ]);
    expect(context.readsDeclarations).toEqual(['const _reads0 = [0, 1];']);
  });

  it('gives the block of an expression the slot of its anchor, none to the last one of its parent, never separated from a text', async () => {
    const root = new GeneratorContext(cache);
    const context = new GeneratorContext(root);
    context.tracksNodes = true;
    await generateRender(parse('@render row()()'), 'for0', '0', context, 'anchor', true);
    await generateRender(parse('@render row()()'), 'if0', '1', context, null, true, true);

    expect(root.constantDeclarations).toEqual([
      'const for0__render0$render = { ref: for0__render0$ref, slot: 5, update: _runRenderRef, effect: 0 };',
      'const if0__render1$render = { ref: if0__render1$ref, last: true, container: 1, update: _runRenderRef, effect: 1 };'
    ]);
  });

  it('throws for a template creating its content in another namespace', async () => {
    await expect(generateRender(parse('@render row()'), 'root', '0', new GeneratorContext(withTemplate('svg')), null, false)).rejects.toThrow('Template "row" is declared among SVG elements, and its content cannot be rendered among HTML elements');
  });
});
