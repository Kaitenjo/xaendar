import type { ExtensionNode } from '../../parser/types/nodes/extension-node.type';

/**
 * What a node of an extension does in the browser: `static` when it renders the same where the server writes it, with no
 * code of its own running there, `interactive` when it needs the browser (a signal it reads, a listener, a runtime
 * helper working after the page loads). A component rendering only static nodes can stay static; a node of an
 * extension saying nothing counts as interactive.
 */
export type ExtensionUsage = 'static' | 'interactive' | ((node: ExtensionNode) => 'static' | 'interactive');
