// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import type { AgentMessage } from '../../types/agent-message.type';
import type { InspectedNode } from '../../types/inspected-node.type';
import type { PanelMessage } from '../../types/panel-message.type';
import type { Runtime } from '../../types/runtime.type';
import { DEVTOOLS_GLOBAL, type DevtoolsGlobal, startDevtools } from './start-devtools.util';

const page = globalThis as unknown as Record<string, DevtoolsGlobal | undefined>;
const messages = new Array<AgentMessage>();
addEventListener('message', ({ data }) => {
  const { source, message } = data as { source: string, message: AgentMessage };
  if (source === 'xaendar-agent') {
    messages.push(message);
  }
});

/**
 * Sends a message as the panel of the extension does, through the window.
 */
const send = (message: PanelMessage): boolean => window.dispatchEvent(new MessageEvent('message', { data: { source: 'xaendar-panel', message }, source: window } as unknown as MessageEventInit));

it('starts once per page, and loads the runtime once a panel connects and the application installed the signals', async () => {
  const { promise: evaluated, resolve: evaluate } = Promise.withResolvers<void>();
  const load = vi.fn(async (): Promise<Runtime> => {
    await evaluated;
    return [await import('@xaendar/core/devtools')];
  });
  startDevtools(load, { panel: '/panel/' });
  startDevtools(load, { panel: '/panel/' });
  expect(Array.from(document.documentElement.children).filter(({ shadowRoot }) => shadowRoot)).toHaveLength(1);

  // An element with id="Signal", which the global object inherits, is not the signals of the application
  const inherited = Object.getPrototypeOf(globalThis);
  Object.defineProperty(inherited, 'Signal', { value: document.createElement('p'), writable: true, configurable: true });
  send({ type: 'connect' });
  await new Promise(resolve => setTimeout(resolve, 60));
  Reflect.deleteProperty(inherited, 'Signal');
  expect(load).not.toHaveBeenCalled();

  // The application starts: the differences of its hydration are kept, up to a limit, and its signals named
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
  const { signal } = await import('@xaendar/reactivity');
  const { _defineRender, _scope, CustomElement } = await import('@xaendar/core');
  const { HEADER } = await import('../../../../core/src/costants');
  // Loaded here, where nothing waits for it with a time limit: a busy machine takes seconds
  await import('@xaendar/core/devtools');
  const early = signal(1);
  const late = signal(2);
  page[DEVTOOLS_GLOBAL]!.names('state', { early });
  for (let i = 0; i < 300; i++) {
    page[DEVTOOLS_GLOBAL]!.hook.mismatch!('x-a', String(i));
  }

  evaluate();
  class Reader extends CustomElement {
    constructor() {
      super();
      this.effect(() => void (early() + late()));
    }
  }

  _defineRender(Reader as never, () => _scope(null, { size: HEADER, nodes: HEADER } as never));
  customElements.define('x-start-reader', Reader);
  const element = document.body.appendChild(document.createElement('x-start-reader'));
  await vi.waitFor(() => expect(messages.find(({ type }) => type === 'mismatches')).toMatchObject({ mismatches: { length: 200 } }));
  expect(load).toHaveBeenCalledOnce();

  page[DEVTOOLS_GLOBAL]!.names('state', { late });
  const id = await vi.waitFor(() => {
    const tree = messages.findLast((message): message is Extract<AgentMessage, { type: 'tree' }> => message.type === 'tree')!;
    return tree.nodes.find(({ name }) => name === element.localName)!.id;
  });
  send({ type: 'select', id });
  const inspected = await vi.waitFor(() => messages.findLast((message): message is { type: 'inspected', node: InspectedNode } => message.type === 'inspected' && !!message.node)!.node);
  expect(inspected.effects[0].sources.map(({ name }) => name)).toEqual(['state.early', 'state.late']);

  // An element chosen in the page is selected
  send({ type: 'pick', active: true });
  await vi.waitFor(() => expect(messages).toContainEqual({ type: 'picking', active: true }));
  messages.length = 0;
  document.body.click();
  await vi.waitFor(() => expect(messages).toContainEqual({ type: 'inspected' }));
  send({ type: 'disconnect' });
});
