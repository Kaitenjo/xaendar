// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import type { AgentMessage } from '../../../../src/types/agent-message.type';
import { connectPanel, isExtension, type Send } from './panel-connection';

afterEach(() => vi.unstubAllGlobals());

/**
 * Connects a panel keeping the messages it receives.
 */
function connect(): { readonly received: AgentMessage[], readonly send: Send, readonly leave: () => void } {
  const received = new Array<AgentMessage>();
  return connectPanel(send => ({ received, send, leave: vi.fn(), receive: (message: AgentMessage) => void received.push(message) }));
}

it('talks with the page holding its frame, and with no other window', () => {
  const postMessage = vi.spyOn(parent, 'postMessage').mockImplementation(() => undefined);
  const { received, send } = connect();
  expect(isExtension()).toBe(false);
  expect(received).toEqual([{ type: 'ready' }]);

  send({ type: 'connect' });
  expect(postMessage).toHaveBeenCalledExactlyOnceWith({ source: 'xaendar-panel', message: { type: 'connect' } }, location.origin);

  const message = { type: 'recording', active: true } as const;
  const dispatch = (data: unknown, source: unknown, origin = location.origin) => dispatchEvent(new MessageEvent('message', { data, source, origin } as MessageEventInit));
  dispatch({ source: 'xaendar-agent', message }, {});
  dispatch({ source: 'xaendar-agent', message }, parent, 'https://example.com');
  dispatch({ source: 'xaendar-panel', message }, parent);
  dispatch(null, parent);
  expect(received).toHaveLength(1);
  dispatch({ source: 'xaendar-agent', message }, parent);
  expect(received).toEqual([{ type: 'ready' }, message]);
  postMessage.mockRestore();
});

it('talks with the tab the devtools of the browser inspect, through the script of the extension in its pages', () => {
  const createEvent = <Value>() => {
    const listeners = new Array<(value: Value) => void>();
    return { addListener: (listener: (value: Value) => void) => void listeners.push(listener), emit: (value: Value) => listeners.forEach(listener => listener(value)) };
  };
  const createPort = (id: number) => ({ postMessage: vi.fn(), onMessage: createEvent<AgentMessage>(), onDisconnect: createEvent<unknown>(), sender: { tab: { id } } });
  const onConnect = createEvent<unknown>();
  const inspectedWindow = { tabId: 7, eval: vi.fn() };
  // The browser may give a page the object without the devtools
  vi.stubGlobal('chrome', { runtime: { onConnect } });
  expect(isExtension()).toBe(false);

  vi.stubGlobal('chrome', { runtime: { onConnect }, devtools: { inspectedWindow } });
  expect(isExtension()).toBe(true);
  const { received, send, leave } = connect();
  expect(inspectedWindow.eval).toHaveBeenCalledExactlyOnceWith('postMessage({"source":"xaendar-extension"}, location.origin)');
  send({ type: 'connect' });

  const other = createPort(8);
  const page = createPort(7);
  onConnect.emit(other);
  onConnect.emit(page);
  other.onMessage.emit({ type: 'recording', active: true });
  page.onMessage.emit({ type: 'ready' });
  send({ type: 'connect' });
  expect(received).toEqual([{ type: 'ready' }]);
  expect(other.postMessage).not.toHaveBeenCalled();
  expect(page.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'connect' });

  // The tab loads another page, whose script connects before the end of the previous connection is told
  const next = createPort(7);
  onConnect.emit(next);
  page.onDisconnect.emit(undefined);
  expect(leave).not.toHaveBeenCalled();
  next.onDisconnect.emit(undefined);
  expect(leave).toHaveBeenCalledOnce();
});
