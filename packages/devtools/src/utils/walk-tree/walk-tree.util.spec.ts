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
  isComponent: (element: Element) => element.localName.startsWith('x-'),
  getLifecycleState: () => 'hydrating',
  getAppliedDirectives: (element: Element) => element.hasAttribute('mark') ? [new Mark() as CustomDirective] : []
} as unknown as CoreRuntime;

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

  it('leaves out the elements of a page too large, telling how many', () => {
    const root = document.createElement('div');
    root.append(...Array.from({ length: 5010 }, () => document.createElement('y-b')));
    const { nodes, elements, more } = walkTree(core, root, new WeakMap());

    expect([nodes.length, elements.size, more]).toEqual([5000, 5000, 10]);
  });
});
