import type { AgentMessage } from '../src/types/agent-message.type';
import type { Envelope } from '../src/types/envelope.type';
import type { PanelMessage } from '../src/types/panel-message.type';
import type { ExtensionApi, PagePort } from './chrome.type';

declare const chrome: ExtensionApi;

/*
  The script the browser runs in the pages of a dev server: it carries the messages between the agent, which reads them
  from the window, and the panel, which cannot reach the page. It connects once the agent starts, a panel being open since
  the previous page, and once a panel opens, which says so in the page (`open`). With no panel the browser ends the
  connection at once.
*/
let port: PagePort | undefined;

/**
 * Tells the agent something, as its panel does.
 *
 * @param message - The message.
 */
function tell(message: PanelMessage): void {
  postMessage({ source: 'xaendar-panel', message } satisfies Envelope, location.origin);
}

/**
 * Connects to the panel of the tab, unless it is.
 */
function connect(): void {
  if (port) {
    return;
  }

  const opened = port = chrome.runtime.connect();
  opened.onMessage.addListener(tell);
  opened.onDisconnect.addListener(() => {
    // Read, or the browser logs in the page that no panel was there
    void chrome.runtime.lastError;
    port = undefined;
    tell({ type: 'disconnect' });
  });
}

/**
 * Connects to the panel of the tab and tells it to read the page from the start.
 */
function announce(): void {
  connect();
  port!.postMessage({ type: 'ready' });
}

addEventListener('message', ({ data, source }: MessageEvent<Partial<Envelope> | null>) => {
  if (source !== window) {
    return;
  }

  if (data?.source === 'xaendar-agent') {
    const message = data.message as AgentMessage;
    if (message.type === 'ready') {
      connect();
    }

    port?.postMessage(message);
  } else if (data?.source === 'xaendar-extension') {
    announce();
  }
});

// The browser may store the page the user leaves and show it again as it was: the connection does not outlive that, and
// its end is not told
addEventListener('pagehide', ({ persisted }) => {
  if (persisted && port) {
    port.disconnect();
    port = undefined;
    tell({ type: 'disconnect' });
  }
});
addEventListener('pageshow', ({ persisted }) => {
  if (persisted) {
    announce();
  }
});
