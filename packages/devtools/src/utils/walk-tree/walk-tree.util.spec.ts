// @vitest-environment happy-dom
import type { CustomDirective } from '@xaendar/core/devtools';
import { describe, expect, it } from 'vitest';
import type { CoreRuntime } from '../../types/runtime.type';
import { walkTree } from './walk-tree.util';

class Mark { }

/**
 * A runtime of whose components nothing is needed but what the elements are.
 */
const core = {
  isComponent: (element: Element) => element.tagName.startsWith('X-'),
  getLifecycleState: () => 'hydrating',
  getAppliedDirectives: (element: Element) => element.hasAttribute('mark') ? [new Mark() as CustomDirective] : []
} as unknown as CoreRuntime;

/**
 * Hides members of a form as the browser does when it holds fields of those names.
 */
function hide(form: HTMLFormElement, field: Element, ...names: string[]): void {
  for (const name of names) {
    Object.defineProperty(form, name, { configurable: true, value: field });
  }
}

describe('walkTree()', () => {
  it('lists the components, the custom elements and the elements with directives, the shadow root before the content', () => {
    const root = document.createElement('div');
    root.innerHTML = '<main><x-a><y-b></y-b></x-a></main><p mark><span></span></p><y-devtools><x-c></x-c></y-devtools>';
    root.querySelector('x-a')!.attachShadow({ mode: 'open' }).innerHTML = '<div><x-d></x-d></div>';
    const ids = new WeakMap<Element, number>();
    const tree = walkTree(core, root, ids, root.lastElementChild!);

    expect(tree.nodes.map(({ depth, name, kind, state, directives }) => [depth, name, kind, state, directives])).toEqual([
      [0, 'x-a', 'component', 'hydrating', []],
      [1, 'x-d', 'component', 'hydrating', []],
      [1, 'y-b', 'custom', undefined, []],
      [0, 'p', 'element', undefined, ['Mark']]
    ]);
    expect(tree.elements.get(tree.nodes[2].id)).toBe(root.querySelector('y-b'));
    expect(walkTree(core, root, ids, root.lastElementChild!).nodes).toEqual(tree.nodes);
  });

  it('goes past a form whose fields have the names of what it reads', () => {
    const root = document.createElement('div');
    root.innerHTML = '<fieldset></fieldset><form mark><x-a></x-a></form><x-b></x-b>';
    hide(root.querySelector('form')!, root.querySelector('fieldset')!, 'localName', 'shadowRoot', 'firstElementChild', 'nextElementSibling');

    expect(walkTree(core, root, new WeakMap()).nodes.map(({ depth, name }) => [depth, name])).toEqual([[0, 'form'], [1, 'x-a'], [0, 'x-b']]);
  });

  it('leaves out the elements of a page too large, telling how many', () => {
    const root = document.createElement('div');
    root.append(...Array.from({ length: 5010 }, () => document.createElement('y-b')));
    const { nodes, elements, more } = walkTree(core, root, new WeakMap());

    expect([nodes.length, elements.size, more]).toEqual([5000, 5000, 10]);
  });
});
