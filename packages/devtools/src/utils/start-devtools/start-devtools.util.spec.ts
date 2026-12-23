// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { DEVTOOLS_GLOBAL, type DevtoolsGlobal, startDevtools } from './start-devtools.util';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const core = await import('@xaendar/core/devtools');
const page = globalThis as unknown as Record<string, DevtoolsGlobal | undefined>;

afterEach(() => {
  core.setDevtoolsHook({});
  delete page[DEVTOOLS_GLOBAL];
});

it('starts the devtools once per page, whose modules name their signals', async () => {
  startDevtools(core, undefined, { panel: '/panel/' });
  startDevtools(core, undefined, { panel: '/panel/' });
  const hosts = Array.from(document.documentElement.children).filter(({ shadowRoot }) => shadowRoot);
  expect(hosts).toHaveLength(1);
  expect(() => page[DEVTOOLS_GLOBAL]!.names('src/state.ts', { count: new Signal.State(1) })).not.toThrow();

  // The agent answers through the window, as for the panel of the extension
  const tree = new Promise<unknown>(resolve => addEventListener('message', ({ data }) => (data as { message?: { type: string } }).message?.type === 'tree' && resolve(data)));
  window.dispatchEvent(new MessageEvent('message', { data: { source: 'xaendar-panel', message: { type: 'connect' } }, source: window } as unknown as MessageEventInit));
  await expect(tree).resolves.toEqual({ source: 'xaendar-agent', message: { type: 'tree', nodes: [], more: 0 } });
  window.dispatchEvent(new MessageEvent('message', { data: { source: 'xaendar-panel', message: { type: 'disconnect' } }, source: window } as unknown as MessageEventInit));
});
