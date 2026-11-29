import { describe, expect, it } from 'vitest';
import { HEADER } from '../../costants';
import { _scope } from '../context/context.util';
import { _templateRef } from '../template/template.util';
import { _setContentTemplates, getContentTemplate, getContentTemplates, NO_CONTENT_TEMPLATES } from './content-templates.util';

const LAYOUT = { size: HEADER, nodes: HEADER };

describe('content templates', () => {
  it('passes to an element the templates written among its children, each one read as a value in the context rendering it', () => {
    const element = {};
    const context = _scope(null, LAYOUT);
    const row = { render: () => context, parameters: [] };
    const header = { render: () => context, parameters: [] };

    _setContentTemplates(element, context, [{ name: 'row', template: row }, { name: 'header', template: header }]);

    expect(getContentTemplate(element, 'row')).toBe(_templateRef(context, 0, row));
    expect(getContentTemplate(element, 'header')).toBe(_templateRef(context, 0, header));
    expect(getContentTemplate(element, 'footer')).toBeUndefined();
  });

  it('finds no template on an element receiving none', () => {
    expect(getContentTemplate({}, 'row')).toBeUndefined();
  });

  it('gives all the templates of a name in their order, with their attributes, an exact frozen array the first one reads', () => {
    const element = {};
    const context = _scope(null, LAYOUT);
    const name = { render: () => context, parameters: [] };
    const total = { render: () => context, parameters: [] };
    const row = { render: () => context, parameters: [] };
    const header = Object.freeze({ header: 'Total' });

    _setContentTemplates(element, context, [{ name: 'column', template: name }, { name: 'row', template: row }, { name: 'column', template: total, attributes: header }]);

    const columns = getContentTemplates(element, 'column')!;
    expect(columns).toEqual([
      { template: _templateRef(context, 0, name), attributes: {} },
      { template: _templateRef(context, 0, total), attributes: { header: 'Total' } }
    ]);
    expect(columns[1].attributes).toBe(header);
    expect(Object.isFrozen(columns)).toBe(true);
    expect(Object.isFrozen(columns[0])).toBe(true);
    expect(Object.isFrozen(columns[0].attributes)).toBe(true);
    expect(getContentTemplate(element, 'column')).toBe(_templateRef(context, 0, name));
    expect(getContentTemplates(element, 'footer')).toBe(NO_CONTENT_TEMPLATES);
    expect(getContentTemplates({}, 'column')).toBeUndefined();
  });
});
