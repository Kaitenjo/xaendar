import type { TreeNode } from '../../../../src/types/tree-node.type';

/**
 * An element of the tree as the list shows it.
 */
export type TreeRow = {
  /**
   * The element.
   */
  readonly node: TreeNode;
  /**
   * Whether it holds others.
   */
  readonly parent: boolean;
  /**
   * Whether the ones it holds are shown.
   */
  readonly open: boolean;
  /**
   * Its position among the rows of the elements held by the same one, from 1.
   */
  readonly position: number;
  /**
   * Those rows, the ones after it included.
   */
  readonly siblings: { readonly count: number };
};

/**
 * Lists the elements the tree shows: the ones held by a closed one left out, or, while searching, the ones whose name or
 * directives match, with the elements holding them.
 *
 * @param nodes - The elements, each one followed by the ones it holds.
 * @param closed - The identifiers of the closed ones.
 * @param search - The text searched, empty for none.
 * @returns The rows.
 */
export function toTreeRows(nodes: readonly TreeNode[], closed: ReadonlySet<number>, search: string): TreeRow[] {
  const text = search.trim().toLowerCase();
  const rows = new Array<TreeRow>();
  // The depth of the closed element holding the current one
  let hidden = Infinity;
  const kept = text ? findMatches(nodes, text) : undefined;
  // The rows counted so far among the ones held by each element open around the current one, by depth
  const counts = new Array<{ count: number }>();
  const add = (node: TreeNode, parent: boolean, open: boolean): void => {
    counts.length = Math.min(counts.length, node.depth + 1);
    const siblings = counts[node.depth] ??= { count: 0 };
    rows.push({ node, parent, open, position: ++siblings.count, siblings });
  };
  nodes.forEach((node, index) => {
    if (kept) {
      if (kept.has(node)) {
        add(node, isParent(nodes, index), true);
      }

      return;
    }

    if (node.depth > hidden) {
      return;
    }

    const parent = isParent(nodes, index);
    const open = parent && !closed.has(node.id);
    hidden = parent && !open ? node.depth : Infinity;
    add(node, parent, open);
  });
  return rows;
}

/**
 * Tells whether an element holds others: the one after it is deeper.
 *
 * @param nodes - The elements.
 * @param index - The index of the element.
 * @returns `true` when it does.
 */
function isParent(nodes: readonly TreeNode[], index: number): boolean {
  return nodes[index + 1]?.depth > nodes[index].depth;
}

/**
 * Finds the elements matching a search and the ones holding them.
 *
 * @param nodes - The elements.
 * @param text - The text, in lower case.
 * @returns The elements.
 */
function findMatches(nodes: readonly TreeNode[], text: string): Set<TreeNode> {
  const kept = new Set<TreeNode>();
  const holders = new Array<TreeNode>();
  for (const node of nodes) {
    holders.length = node.depth;
    holders.push(node);
    if ([node.name, ...node.directives].some(name => name.toLowerCase().includes(text))) {
      holders.forEach(holder => kept.add(holder));
    }
  }

  return kept;
}

/**
 * Finds the elements holding another one.
 *
 * @param nodes - The elements, each one followed by the ones it holds.
 * @param id - The identifier of the element.
 * @returns The identifiers of the ones holding it, from the farthest, none when the tree does not have it.
 */
export function findHolders(nodes: readonly TreeNode[], id: number | undefined): number[] {
  const holders = new Array<number>();
  for (const node of nodes) {
    holders.length = node.depth;
    if (node.id === id) {
      return holders;
    }

    holders.push(node.id);
  }

  return [];
}

/**
 * Finds the element a key of the tree moves to, as the ones of the systems do: the arrows up and down go through the
 * rows, `Home` and `End` to the first and the last one, the left arrow closes an open element or goes to the one holding
 * it, the right one opens a closed element or goes to the first it holds.
 *
 * @param rows - The rows.
 * @param selected - The identifier of the element selected.
 * @param key - The key.
 * @returns The element to select or the one to open or close, `undefined` for any other key.
 */
export function moveInTree(rows: readonly TreeRow[], selected: number | undefined, key: string): { readonly select?: number, readonly toggle?: number } | undefined {
  const index = rows.findIndex(({ node }) => node.id === selected);
  const row = rows[index] as TreeRow | undefined;
  const at = (position: number): { readonly select?: number } | undefined => rows[position] && { select: rows[position].node.id };
  switch (key) {
    case 'ArrowDown':
      return at(index + 1);

    case 'ArrowUp':
      return at(index === -1 ? rows.length - 1 : index - 1);

    case 'Home':
      return at(0);

    case 'End':
      return at(rows.length - 1);

    case 'ArrowLeft':
      return row && (row.open ? { toggle: row.node.id } : at(rows.findLastIndex(({ node }, position) => position < index && node.depth < row.node.depth)));

    case 'ArrowRight':
      return row?.parent ? row.open ? at(index + 1) : { toggle: row.node.id } : undefined;

    default:
      return undefined;
  }
}
