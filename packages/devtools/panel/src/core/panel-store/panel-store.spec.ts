import { beforeEach, expect, it, vi } from 'vitest';
import type { PanelMessage } from '../../../../src/types/panel-message.type';
import type { UpdateView } from '../../../../src/types/update-view.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { PanelStore } = await import('./panel-store');

const send = vi.fn((_message: PanelMessage) => undefined);
const createUpdate = (id: number): UpdateView => ({ id, at: 0, duration: 1, causes: [], work: [], more: 0 });
let store: InstanceType<typeof PanelStore>;

beforeEach(() => {
  send.mockClear();
  store = new PanelStore(send);
});

it('shows what the agent sends', () => {
  const node = { id: 1, depth: 0, name: 'x-app', kind: 'component', directives: [] } as const;
  const inspected = { id: 1, name: 'x-app', owners: [], effects: [], moreEffects: 0 };
  expect(store.connected()).toBe(false);
  store.receive({ type: 'tree', nodes: [node], more: 2 });
  store.receive({ type: 'inspected', node: inspected });
  store.receive({ type: 'mismatches', mismatches: [{ host: 'x-app', detail: 'text' }] });
  store.receive({ type: 'recording', active: true });
  expect([store.connected(), store.tree(), store.more(), store.node(), store.recording()]).toEqual([true, [node], 2, inspected, true]);
  expect(store.mismatches()).toHaveLength(1);
});

it('connects to each page, forgetting the previous one', () => {
  store.receive({ type: 'inspected', node: { id: 1, name: 'x-app', owners: [], effects: [], moreEffects: 0 } });
  store.receive({ type: 'picking', active: true });
  store.receive({ type: 'update', update: createUpdate(1), profile: [] });
  store.receive({ type: 'ready' });
  expect([store.node(), store.picking(), store.updates()]).toEqual([undefined, false, []]);
  expect(send).toHaveBeenCalledExactlyOnceWith({ type: 'connect' });
});

it('shows the components once an element is chosen', () => {
  store.tab.set('updates');
  store.receive({ type: 'picking', active: true });
  expect([store.picking(), store.tab()]).toEqual([true, 'updates']);
  store.receive({ type: 'picking', active: false });
  expect([store.picking(), store.tab()]).toEqual([false, 'components']);
});

it('keeps the last updates, the newest first, and forgets them when another recording starts', () => {
  for (let id = 0; id < 310; id++) {
    store.receive({ type: 'update', update: createUpdate(id), profile: [{ owner: 'x-app', renders: 0, runs: id, time: 0 }] });
  }

  expect([store.updates().length, store.updates()[0].id, store.profile()[0].runs]).toEqual([300, 309, 309]);
  store.receive({ type: 'recording', active: true });
  store.toggleRecording();
  expect(store.updates()).toHaveLength(300);
  store.receive({ type: 'recording', active: false });
  store.toggleRecording();
  expect([store.updates(), store.profile()]).toEqual([[], []]);
  expect(send.mock.calls).toEqual([[{ type: 'record', active: false }], [{ type: 'record', active: true }]]);
});

it('selects an element and shows it', () => {
  store.tab.set('hydration');
  store.show(3);
  expect(store.tab()).toBe('components');
  expect(send).toHaveBeenCalledWith({ type: 'select', id: 3 });
});

it('is no longer connected once the tab leaves the page', () => {
  store.receive({ type: 'tree', nodes: [], more: 0 });
  store.receive({ type: 'recording', active: true });
  store.leave();
  expect([store.connected(), store.recording()]).toEqual([false, false]);
});
