import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../../parser/parser/parser';
import type { TemplateNode } from '../../../parser/types/nodes/template-node.type';
import { TypeCheckContext } from '../../models/context/context';
import type { ProcessNode } from '../../types/type-checker-process-node.type';
import { typeCheckTemplate } from './type-check-template.state';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse()[0] as TemplateNode;

describe('typeCheckTemplate', () => {
  it('checks the content in an arrow function taking the parameters as declared, mapped onto their names and types', () => {
    const template = '<template row(item: Item, index: number)><p /></template>';
    const contexts = new Array<TypeCheckContext>();
    const processNode: ProcessNode = (_node, context) => {
      contexts.push(context);
      return [{ text: 'child;' }];
    };
    const context = new TypeCheckContext();
    const lines = typeCheckTemplate(parse(template), processNode, context);

    expect(lines.map(({ text }) => text)).toEqual([
      'const __template0 = (item: Item, index: number): void => {',
      '  child;',
      '};'
    ]);
    const at = (name: string) => ({ start: template.indexOf(name), end: template.indexOf(name) + name.length });
    const column = (text: string) => lines[0].text.indexOf(text);
    expect(lines[0].mappings).toEqual([
      { columnStart: column('item'), columnEnd: column('item') + 4, original: at('item') },
      { columnStart: column('Item,'), columnEnd: column('Item,') + 4, original: at('Item') },
      { columnStart: column('index'), columnEnd: column('index') + 5, original: at('index') },
      { columnStart: column('number'), columnEnd: column('number') + 6, original: at('number') }
    ]);
    // The content reads the parameters as written, as variables, in a scope nested in the one declaring the template
    const [contentContext] = contexts;
    expect(contentContext).not.toBe(context);
    expect(contentContext.getUnresolvableIdentifierKind('item')).toBe('variable');
    expect(context.hasUnresolvableIdentifier('item')).toBe(false);
  });

  it('writes the parameters whose argument may be left out as optional, with their default value', () => {
    const template = '<template row(item: Item, label = item.name + suffix, dense: boolean = false, count?: number)></template>';
    const [first] = typeCheckTemplate(parse(template), () => [], new TypeCheckContext());

    expect(first.text).toBe('const __template0 = (item: Item, label = item.name + root.suffix, dense: boolean = false, count?: number): void => {');
    const column = first.text.indexOf('item.name');
    const start = template.indexOf('item.name');
    expect(first.mappings).toEqual(expect.arrayContaining([
      { columnStart: column, columnEnd: column + 4, original: { start, end: start + 4 } }
    ]));
  });

  it('checks the content of a template without parameters in an arrow function without parameters, declaring the names of its scope', () => {
    const lines = typeCheckTemplate(parse('<template row()><input #field /></template>'), () => [], new TypeCheckContext());

    expect(lines.map(({ text }) => text)).toEqual([
      'const __template0 = (): void => {',
      '  let field!: (globalThis.HTMLElementTagNameMap extends { \'input\': infer Type } ? Type : globalThis.HTMLElement);',
      '};'
    ]);
  });

  it('types a parameter written without type by the argument the component the template is given to renders it with', () => {
    const template = '<template row(user, index = 0)></template>';
    const context = new TypeCheckContext();
    context.addExpectedParameters(0);
    const [first] = typeCheckTemplate(parse(template), () => [], context);

    expect(first.text).toBe('const __template0 = (user: __Expected0[0], index = 0): void => {');
    const column = first.text.indexOf('__Expected0[0]');
    expect(first.mappings).toContainEqual({ columnStart: column, columnEnd: column + '__Expected0[0]'.length, original: { start: template.indexOf('user'), end: template.indexOf('user') + 4 } });
  });

  it('throws on a parameter written without type when no component gives it its type', () => {
    const template = '<template row(item: Item, user)></template>';

    expect(() => typeCheckTemplate(parse(template), () => [], new TypeCheckContext())).toThrow(expect.objectContaining({
      message: 'The parameter \'user\' of template "row" needs a type or a default value, e.g. user: string or user = \'\': only a template given to a component reading it from its content (@Query.contentTemplate) takes the types of its arguments from it',
      cause: { start: template.indexOf('user'), end: template.indexOf('user') + 4 }
    }));
  });

  it('throws for static attributes on a template that is not passed as content to a component, pointing to the first one', () => {
    const template = '<template column(row: Row) header="Name"></template>';
    expect(() => typeCheckTemplate(parse(template), () => [], new TypeCheckContext())).toThrow(expect.objectContaining({
      message: 'The attributes of the template "column" describe it to a component it is given to as content, which reads them with @Query.contentTemplateAll: write the template among the children of the element of a component, or remove them',
      cause: expect.objectContaining({ start: template.indexOf('header') })
    }));

    const context = new TypeCheckContext();
    context.addContentTemplate(0);
    expect(typeCheckTemplate(parse(template), () => [], context)[0].text).toBe('const __template0 = (row: Row): void => {');
  });
});

