// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import type { AgentMessage } from '../../../../src/types/agent-message.type';
import { connectPanel, isExtension, type Send } from './panel-connection';

afterEach(() => vi.unstubAllGlobals());

/**
 * Connects a panel keeping the messages it receives.
 */
function connect(): { readonly received: AgentMessage[], readonly send: Send } {
  const received = new Array<AgentMessage>();
  return connectPanel(send => ({ received, send, receive: (message: AgentMessage) => void received.push(message) }));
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

it('talks with the tab the devtools of the browser inspect, through the extension', () => {
  let listener!: (message: AgentMessage) => void;
  const port = { postMessage: vi.fn(), onMessage: { addListener: (given: typeof listener) => { listener = given; } } };
  const runtime = { connect: vi.fn(() => port) };
  // The extensions of the browser give every page an object without the devtools
  vi.stubGlobal('chrome', { runtime });
  expect(isExtension()).toBe(false);

  vi.stubGlobal('chrome', { runtime, devtools: { inspectedWindow: { tabId: 7 } } });
  const { received, send } = connect();
  expect(runtime.connect).toHaveBeenCalledExactlyOnceWith({ name: 'panel:7' });
  send({ type: 'close' });
  expect(port.postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'close' });
  listener({ type: 'recording', active: false });
  expect(received).toEqual([{ type: 'ready' }, { type: 'recording', active: false }]);
});
