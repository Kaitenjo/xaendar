import type { AgentMessage } from '../../../../src/types/agent-message.type';
import type { Envelope } from '../../../../src/types/envelope.type';
import type { PanelMessage } from '../../../../src/types/panel-message.type';

/**
 * A port of the browser extension, as far as the panel uses one.
 */
type Port = {
  /**
   * Sends a message.
   *
   * @param message - The message.
   */
  postMessage(message: unknown): void;
  /**
   * The messages received.
   */
  readonly onMessage: { addListener(listener: (message: AgentMessage) => void): void };
};

/**
 * The API of the browser extension, there in its panel alone.
 */
type ExtensionApi = {
  /**
   * The devtools of the browser.
   */
  readonly devtools?: { readonly inspectedWindow: { readonly tabId: number } };
  /**
   * The messages.
   */
  readonly runtime: { connect(info: { readonly name: string }): Port };
};

/**
 * What the panel tells the agent through the connection.
 */
export type Send = (message: PanelMessage) => void;

/**
 * What reads the messages of the agent.
 */
export type Receiver = {
  /**
   * Reads a message.
   *
   * @param message - The message.
   */
  receive(message: AgentMessage): void;
};

/**
 * Tells whether the panel is the one of the browser extension, rather than the one of the page.
 *
 * @returns `true` in the extension.
 */
export function isExtension(): boolean {
  return !!extensionApi()?.devtools;
}

/**
 * Connects the panel to the agent of the page: the page holding its frame, or the tab the devtools of the browser
 * inspect.
 *
 * @param create - Creates what reads the messages, given how to answer.
 * @returns What it created.
 */
export function connectPanel<Store extends Receiver>(create: (send: Send) => Store): Store {
  const store = isExtension() ? connectTab(create, extensionApi()!) : connectParent(create);
  store.receive({ type: 'ready' });
  return store;
}

/**
 * Connects the panel to the page holding its frame. A message of any other window is left out.
 *
 * @param create - Creates what reads the messages.
 * @returns What it created.
 */
function connectParent<Store extends Receiver>(create: (send: Send) => Store): Store {
  const store = create(message => parent.postMessage({ source: 'xaendar-panel', message } satisfies Envelope, location.origin));
  addEventListener('message', ({ data, source, origin }: MessageEvent<Partial<Envelope> | null>) => {
    if (source === parent && origin === location.origin && data?.source === 'xaendar-agent') {
      store.receive(data.message as AgentMessage);
    }
  });
  return store;
}

/**
 * Connects the panel to the tab inspected, through the background of the extension.
 *
 * @param create - Creates what reads the messages.
 * @param api - The API of the extension.
 * @returns What it created.
 */
function connectTab<Store extends Receiver>(create: (send: Send) => Store, api: ExtensionApi): Store {
  const port = api.runtime.connect({ name: `panel:${api.devtools!.inspectedWindow.tabId}` });
  const store = create(message => port.postMessage(message));
  port.onMessage.addListener(message => store.receive(message));
  return store;
}

/**
 * Finds the API of the extension.
 *
 * @returns The API, `undefined` out of an extension.
 */
function extensionApi(): ExtensionApi | undefined {
  return (globalThis as { readonly chrome?: ExtensionApi }).chrome;
}
