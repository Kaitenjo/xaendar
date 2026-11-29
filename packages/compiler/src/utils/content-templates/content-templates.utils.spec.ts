import { describe, expect, it } from 'vitest';
import { GeneratorContext } from '../../generator/context/context';
import { Lexer } from '../../lexer/lexer/lexer';
import { Parser } from '../../parser/parser/parser';
import type { ElementNode } from '../../parser/types/nodes/element-node.type';
import type { ContextCache } from '../../types/context-cache.type';
import { mapContentTemplates } from './content-templates.utils';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse()[0] as ElementNode;

/**
 * Creates the context of the scope rendering the element.
 */
const declaring = (): GeneratorContext => new GeneratorContext({} as ContextCache);

describe('mapContentTemplates', () => {
  it('describes the templates written among the children of the element, in order, by their name and their template', () => {
    const template = '<my-list><template row(item: string)></template><li></li><template header()></template></my-list>';
    const element = parse(template);
    const row = template.indexOf('<template row');
    const header = template.indexOf('<template header');
    expect(mapContentTemplates(element, declaring())).toEqual([
      `{ name: 'row', template: template_row_${row}$template }`,
      `{ name: 'header', template: template_header_${header}$template }`
    ]);
    expect(mapContentTemplates(element, declaring(), true)).toEqual([
      `{ name: 'row', template: template_row_${row} }`,
      `{ name: 'header', template: template_header_${header} }`
    ]);
  });

  it('describes each template of a repeated name by its own function, with its static attributes as a frozen constant', () => {
    const template = '<my-table><template column(row: Row) header="Name" data-sort sortable></template><template column(row: Row)></template></my-table>';
    const context = declaring();
    const first = template.indexOf('<template column');
    const second = template.lastIndexOf('<template column');

    expect(mapContentTemplates(parse(template), context)).toEqual([
      `{ name: 'column', template: template_column_${first}$template, attributes: template_column_${first}$attributes }`,
      `{ name: 'column', template: template_column_${second}$template }`
    ]);
    expect(context.constantDeclarations).toContain(`const template_column_${first}$attributes = Object.freeze({ 'header': 'Name', 'data-sort': '', 'sortable': '' });`);
  });

  it('describes nothing for an element without templates among its children', () => {
    expect(mapContentTemplates(parse('<my-list><li></li></my-list>'), declaring())).toEqual([]);
  });

  it('throws for a template passed to an element a structural directive is applied to, pointing to its name', () => {
    const template = '<my-list *when><template row()></template></my-list>';
    expect(() => mapContentTemplates(parse(template), declaring())).toThrow('<my-list> cannot receive the template "row" as content: a structural directive is applied to it, whose content is a scope of its own. Apply the directive to an element wrapping it');
    expect(() => mapContentTemplates(parse(template), declaring())).toThrow(expect.objectContaining({ cause: { start: template.indexOf('row'), end: template.indexOf('row') + 3 } }));
  });
});
