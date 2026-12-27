import { describe, expect, it } from 'vitest';
import { Lexer } from '../../lexer/lexer/lexer';
import { Parser } from '../../parser/parser/parser';
import type { RenderNode } from '../../parser/types/nodes/render-node.type';
import type { ElementNamespace } from '../../types/element-namespace.type';
import { CompilerContext } from '../../models/compiler-context/compiler-context.model';
import { getRenderedTemplate, rendersTemplateByName } from './render-target.utils';

const parseRender = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse()[0] as RenderNode;

/**
 * A context declaring the template `row` among elements of a namespace.
 */
const templates = (namespace: ElementNamespace, repeated = false) => {
  const context = new CompilerContext();
  context.addIdentifier('row', 'template', 'template_row');
  context.addTemplate('row', namespace);
  if (repeated) {
    context.addRepeatedTemplate('row');
  }

  return context;
};

describe('rendersTemplateByName', () => {
  it('tells a template of the scope called by name from an expression whose value is a template', () => {
    const renders = (template: string) => rendersTemplateByName(parseRender(template), templates('html'));

    expect(renders('@render row(item)')).toBe(true);
    expect(renders('@render other(item)')).toBe(false);
    expect(renders('@render row()(item)')).toBe(false);
  });
});

describe('getRenderedTemplate', () => {
  it('returns the name of a template creating its content in the namespace of the @render', () => {
    expect(getRenderedTemplate(parseRender('@render row(item)'), templates('svg'), 'svg')).toBe('row');
  });

  it.each([
    ['a name not referring to a template', '@render other(item)'],
    ['an expression', '@render row()(item)'],
    ['a member access', '@render templates.row(item)']
  ])('returns nothing for %s, whose value is the template', (_description, template) => {
    expect(getRenderedTemplate(parseRender(template), templates('html'), 'html')).toBeUndefined();
  });

  it.each([
    ['html', 'svg', 'HTML', 'SVG'],
    ['mathml', 'html', 'MathML', 'HTML'],
    ['svg', 'mathml', 'SVG', 'MathML']
  ] as const)('throws for a template declared among %s elements rendered among %s elements, pointing to its name', (templateNamespace, namespace, templateName, name) => {
    const render = () => getRenderedTemplate(parseRender('@render row(item)'), templates(templateNamespace), namespace);
    expect(render).toThrow(`Template "row" is declared among ${templateName} elements, and its content cannot be rendered among ${name} elements: declare it in the namespace it is rendered in`);
    expect(render).toThrow(expect.objectContaining({ cause: { start: 8, end: 11 } }));
  });

  it('throws for a template whose name several templates of its scope are declared with, pointing to its name', () => {
    const render = () => getRenderedTemplate(parseRender('@render row(item)'), templates('html', true), 'html');
    expect(render).toThrow('Template "row" is declared more than once in this scope, as the templates given as content to components may be: only the component reads them, with @Query.contentTemplateAll. Give the template a name of its own to read it here');
    expect(render).toThrow(expect.objectContaining({ cause: { start: 8, end: 11 } }));
  });
});
