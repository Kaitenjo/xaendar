// @vitest-environment happy-dom
import { beforeAll, expect, it, vi } from 'vitest';
import type { AgentMessage } from '../src/types/agent-message.type';
import type { PanelMessage } from '../src/types/panel-message.type';

/**
 * Creates the page side of a connection, ended and written by the test as the panel does.
 */
function createPort() {
  let receive!: (message: PanelMessage) => void;
  let end!: () => void;
  return {
    postMessage: vi.fn((_message: AgentMessage) => undefined),
    onMessage: { addListener: (listener: typeof receive) => { receive = listener; } },
    onDisconnect: { addListener: (listener: typeof end) => { end = listener; } },
    receive: (message: PanelMessage) => receive(message),
    end: () => end()
  };
}

const ports = new Array<ReturnType<typeof createPort>>();
const told = vi.spyOn(window, 'postMessage').mockImplementation(() => undefined);
const dispatch = (data: unknown, source: unknown = window) => dispatchEvent(new MessageEvent('message', { data, source } as MessageEventInit));

beforeAll(async () => {
  vi.stubGlobal('chrome', { runtime: { connect: () => ports[ports.push(createPort()) - 1] } });
  await import('./content');
});

it('connects once the agent starts or a panel opens, and carries the messages of both', () => {
  dispatch(null);
  dispatch({ source: 'xaendar-agent', message: { type: 'picking', active: true } });
  dispatch({ source: 'xaendar-agent', message: { type: 'ready' } }, {});
  expect(ports).toHaveLength(0);

  dispatch({ source: 'xaendar-agent', message: { type: 'ready' } });
  expect(ports[0].postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'ready' });
  // No panel was open
  ports[0].end();
  expect(told).toHaveBeenLastCalledWith({ source: 'xaendar-panel', message: { type: 'disconnect' } }, location.origin);

  dispatch({ source: 'xaendar-extension' });
  expect(ports).toHaveLength(2);
  expect(ports[1].postMessage).toHaveBeenCalledExactlyOnceWith({ type: 'ready' });
  ports[1].receive({ type: 'connect' });
  expect(told).toHaveBeenLastCalledWith({ source: 'xaendar-panel', message: { type: 'connect' } }, location.origin);
  dispatch({ source: 'xaendar-agent', message: { type: 'recording', active: false } });
  dispatch({ source: 'xaendar-extension' });
  expect(ports).toHaveLength(2);
  expect(ports[1].postMessage.mock.calls).toEqual([[{ type: 'ready' }], [{ type: 'recording', active: false }], [{ type: 'ready' }]]);
});
