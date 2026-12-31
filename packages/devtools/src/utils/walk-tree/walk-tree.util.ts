import { membersOf } from '@xaendar/internals/dom';
import type { CoreRuntime } from '../../types/runtime.type';
import type { TreeNode } from '../../types/tree-node.type';

/**
 * How many elements of the tree are sent.
 */
const MAX_NODES = 5000;

/**
 * The tree of an application, with the elements it is made of.
 */
export type Tree = {
  /**
   * The nodes, each one followed by the ones it holds.
   */
  readonly nodes: readonly TreeNode[];
  /**
   * The elements, by the identifier of their node.
   */
  readonly elements: ReadonlyMap<number, Element>;
  /**
   * How many elements are left out.
   */
  readonly more: number;
};

/**
 * Finds the components of a page, the other custom elements and the elements with directives, through the shadow roots:
 * the elements of the shadow root of a component first, then the ones it receives as content. The forms of the page, whose
 * fields may have the name of any member the walk reads, are read through `membersOf`.
 *
 * @param core - The runtime of the application.
 * @param root - The element to start from, not part of the tree.
 * @param ids - The identifiers given to the elements so far.
 * @param ignored - The element of the devtools, left out with what it holds.
 * @returns The tree.
 */
export function walkTree(core: CoreRuntime, root: Element, ids: WeakMap<Element, number>, ignored?: Element): Tree {
  const nodes = new Array<TreeNode>();
  const elements = new Map<number, Element>();
  let more = 0;

  const visit = (element: Element, depth: number): void => {
    if (element === ignored) {
      return;
    }

    const { localName } = membersOf(element);
    const component = core.isComponent(element);
    const directives = core.getAppliedDirectives(element).map(({ constructor }) => constructor.name);
    const shown = component || directives.length > 0 || localName.includes('-');
    if (shown && nodes.length < MAX_NODES) {
      const id = ids.get(element) ?? nextId++;
      ids.set(element, id);
      elements.set(id, element);
      nodes.push({
        id,
        depth,
        name: localName,
        kind: component ? 'component' : localName.includes('-') ? 'custom' : 'element',
        ...(component && { state: core.getLifecycleState(element) }),
        directives
      });
    } else if (shown) {
      more++;
    }

    visitChildren(element, shown ? depth + 1 : depth);
  };

  const visitChildren = (element: Element, depth: number): void => {
    const members = membersOf(element);
    for (const parent of members.shadowRoot ? [members.shadowRoot, members] : [members]) {
      for (let child = parent.firstElementChild; child; child = membersOf(child).nextElementSibling) {
        visit(child, depth);
      }
    }
  };

  visitChildren(root, 0);
  return { nodes, elements, more };
}

/**
 * The identifier of the next element seen for the first time.
 */
let nextId = 1;
