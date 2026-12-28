import type { ExtensionApi, PanelPort } from '../../../../extension/chrome.type';
import type { AgentMessage } from '../../../../src/types/agent-message.type';
import type { Envelope } from '../../../../src/types/envelope.type';
import type { PanelMessage } from '../../../../src/types/panel-message.type';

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
  /**
   * Forgets the page: the tab left it.
   */
  leave(): void;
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
  const api = extensionApi();
  return api?.devtools ? connectTab(create, api.runtime, api.devtools.inspectedWindow) : connectParent(create);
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
  store.receive({ type: 'ready' });
  return store;
}

/**
 * Connects the panel to the tab inspected, whose page connects to it through the script the extension runs there: once it
 * hears that the panel opened, and at each page the tab loads after. The connections of the other tabs are left out.
 *
 * @param create - Creates what reads the messages.
 * @param runtime - The messages of the extension.
 * @param inspected - The tab.
 * @returns What it created.
 */
function connectTab<Store extends Receiver>(create: (send: Send) => Store, runtime: ExtensionApi['runtime'], inspected: NonNullable<ExtensionApi['devtools']>['inspectedWindow']): Store {
  let page: PanelPort | undefined;
  const store = create(message => page?.postMessage(message));
  runtime.onConnect.addListener(port => {
    if (port.sender?.tab?.id !== inspected.tabId) {
      return;
    }

    page = port;
    port.onMessage.addListener(message => store.receive(message));
    port.onDisconnect.addListener(() => {
      // The next page of the tab may be connected already
      if (page === port) {
        page = undefined;
        store.leave();
      }
    });
  });
  inspected.eval(`postMessage(${JSON.stringify({ source: 'xaendar-extension' } satisfies Envelope)}, location.origin)`);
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
