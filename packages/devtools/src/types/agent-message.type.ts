import type { InspectedNode } from './inspected-node.type';
import type { MismatchView } from './mismatch-view.type';
import type { TreeNode } from './tree-node.type';
import type { ProfileView, UpdateView } from './update-view.type';

/**
 * A message of the agent, which runs in the page, to the panel.
 */
export type AgentMessage =
  /**
   * The agent started: a panel already open connects again.
   */
  | { readonly type: 'ready' }
  /**
   * The tree changed.
   */
  | { readonly type: 'tree', readonly nodes: readonly TreeNode[], readonly more: number }
  /**
   * The element selected changed, or another one is: `undefined` once it left the page.
   */
  | { readonly type: 'inspected', readonly node: InspectedNode | undefined }
  /**
   * The user is choosing an element in the page, or stopped.
   */
  | { readonly type: 'picking', readonly active: boolean }
  /**
   * The agent records the updates, or stopped.
   */
  | { readonly type: 'recording', readonly active: boolean }
  /**
   * An update ended.
   */
  | { readonly type: 'update', readonly update: UpdateView, readonly profile: readonly ProfileView[] }
  /**
   * The HTML of the server the browser did not find as it renders it, from the load of the page.
   */
  | { readonly type: 'mismatches', readonly mismatches: readonly MismatchView[] };
