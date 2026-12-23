import type { AgentMessage } from './agent-message.type';
import type { PanelMessage } from './panel-message.type';

/**
 * A message on the way between the page and the panel, told from the ones of the application by its `source`.
 */
export type Envelope =
  | { readonly source: 'xaendar-agent', readonly message: AgentMessage }
  | { readonly source: 'xaendar-panel', readonly message: PanelMessage };
