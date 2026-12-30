import type { AgentMessage } from '../src/types/agent-message.type';
import type { PanelMessage } from '../src/types/panel-message.type';

/**
 * An event of the API of the browser.
 */
type ExtensionEvent<Value> = {
  /**
   * Listens to the event.
   *
   * @param listener - Called with what happened.
   */
  addListener(listener: (value: Value) => void): void;
};

/**
 * The connection between the page and the panel.
 */
export type Port<Sent, Received> = {
  /**
   * Sends a message to the other side.
   *
   * @param message - The message.
   */
  postMessage(message: Sent): void;
  /**
   * The messages of the other side.
   */
  readonly onMessage: ExtensionEvent<Received>;
  /**
   * The end of the connection, the other side being gone.
   */
  readonly onDisconnect: ExtensionEvent<unknown>;
  /**
   * What opened the connection.
   */
  readonly sender?: { readonly tab?: { readonly id?: number } };
};

/**
 * The connection as the page sees it.
 */
export type PagePort = Port<AgentMessage, PanelMessage> & {
  /**
   * Ends the connection: only the panel hears it.
   */
  disconnect(): void;
};

/**
 * The connection as the panel sees it.
 */
export type PanelPort = Port<PanelMessage, AgentMessage>;

/**
 * The API of the browser, as far as the extension uses it.
 */
export type ExtensionApi = {
  /**
   * The devtools of the browser, there in their pages alone.
   */
  readonly devtools?: {
    readonly inspectedWindow: {
      /**
       * The tab inspected.
       */
      readonly tabId: number;
      /**
       * Runs an expression in the page inspected.
       *
       * @param expression - The expression.
       */
      eval(expression: string): void;
    };
    readonly panels: {
      /**
       * Adds a panel.
       *
       * @param title - Its title.
       * @param iconPath - Its icon.
       * @param pagePath - Its page.
       */
      create(title: string, iconPath: string, pagePath: string): void;
    };
  };
  readonly runtime: {
    /**
     * The error of the last call, which the browser logs unless it is read.
     */
    readonly lastError?: unknown;
    /**
     * Connects to the panels open.
     */
    connect(): PagePort;
    /**
     * The connections of the pages.
     */
    readonly onConnect: ExtensionEvent<PanelPort>;
  };
};
