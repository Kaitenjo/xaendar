// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTENT, HEADER, KEYS, LAYOUT, PARENT, PARENT_NODE } from '../../costants';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { _Context } from '../../types/context.type';
import { _assertPortable } from './portable.util';

/**
 * Creates a scope holding one container, its parent node and its parent given.
 */
function scopeOf(parentNode: Node, parent: _Context | null = null, containers = true): _Context {
  const scope = new Array(HEADER + 3).fill(undefined) as unknown as _Context;
  scope[LAYOUT] = containers ? { size: HEADER + 3, nodes: HEADER, containers: HEADER } : { size: HEADER, nodes: HEADER };
  scope[PARENT_NODE] = parentNode;
  scope[PARENT] = parent;
  return scope;
}

/**
 * A directive connected in a context, applied to an element.
 */
const directiveOf = (element: Element, context: _Context) => ({ element, _context: context }) as unknown as CustomDirective;

describe('_assertPortable', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('throws for an element at the top of a row of a @for, a branch of the row included', () => {
    const list = document.createElement('ul');
    const item = list.appendChild(document.createElement('li'));
    const parent = scopeOf(list);
    const row = scopeOf(list, parent);
    const branch = scopeOf(list, row);
    parent[HEADER + CONTENT] = [row];
    parent[HEADER + KEYS] = ['a'];

    const message = '<li> applies @@portal at the top of a row of a @for, which moves the nodes of its rows when the items change: apply it to an element inside the row';
    expect(() => _assertPortable(directiveOf(item, row))).toThrow(message);
    expect(() => _assertPortable(directiveOf(item, branch))).toThrow(message);
  });

  it('accepts an element inside a row, at the top of a branch of an @if, or of a scope without containers', () => {
    const list = document.createElement('ul');
    const item = list.appendChild(document.createElement('li'));
    const inner = item.appendChild(document.createElement('span'));
    const parent = scopeOf(list);
    const row = scopeOf(list, parent);
    parent[HEADER + CONTENT] = [row];
    parent[HEADER + KEYS] = ['a'];
    const conditional = scopeOf(list);
    const branch = scopeOf(list, conditional);
    conditional[HEADER + CONTENT] = branch;
    conditional[HEADER + KEYS] = 0;
    const plain = scopeOf(list, scopeOf(list, null, false));

    expect(() => _assertPortable(directiveOf(inner, row))).not.toThrow();
    expect(() => _assertPortable(directiveOf(item, branch))).not.toThrow();
    expect(() => _assertPortable(directiveOf(item, plain))).not.toThrow();
    expect(() => _assertPortable(directiveOf(item, scopeOf(list, scopeOf(list, null))))).not.toThrow();
  });

  it('checks nothing in production', async () => {
    vi.stubGlobal('__XAENDAR_DEV__', false);
    vi.resetModules();
    const { _assertPortable: assertInProduction } = await import('./portable.util');
    const list = document.createElement('ul');
    const item = list.appendChild(document.createElement('li'));
    const parent = scopeOf(list);
    const row = scopeOf(list, parent);
    parent[HEADER + CONTENT] = [row];
    parent[HEADER + KEYS] = ['a'];

    expect(() => assertInProduction(directiveOf(item, row))).not.toThrow();
  });
});
