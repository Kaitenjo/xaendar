import type { AgentMessage } from './agent-message.type';

/**
 * The page the agent runs in, as far as it needs one: what carries its messages, and what the user sees of the devtools
 * in the page itself.
 */
export type AgentHost = {
  /**
   * The element of the devtools in the page, left out of the tree.
   */
  readonly element: Element;
  /**
   * Sends a message to the panels connected.
   *
   * @param message - The message.
   */
  post(message: AgentMessage): void;
  /**
   * Shows where an element is.
   *
   * @param element - The element, `undefined` for none.
   */
  highlight(element: Element | undefined): void;
  /**
   * Lets the user choose an element, or stops.
   *
   * @param active - Whether to start.
   */
  pick(active: boolean): void;
};
