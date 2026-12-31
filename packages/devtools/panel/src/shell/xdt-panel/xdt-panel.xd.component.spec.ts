import { createFixture, destroyFixtures, whenStable } from '@xaendar/core/testing';
import { provideRoot, resetRoot } from '@xaendar/di';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InspectedNode } from '../../../../src/types/inspected-node.type';
import type { PanelMessage } from '../../../../src/types/panel-message.type';
import type { TreeNode } from '../../../../src/types/tree-node.type';
import type { UpdateView } from '../../../../src/types/update-view.type';
import type { ValueView } from '../../../../src/types/value-view.type';
import { PanelStore } from '../../core/panel-store/panel-store';
import type { XdtTreeComponent } from '../../components/xdt-tree/xdt-tree.xd.component';
import { XdtPanelComponent } from './xdt-panel.xd.component';

const send = vi.fn((_message: PanelMessage) => undefined);
let store: PanelStore;
let panel: XdtPanelComponent;

const value = (type: ValueView['type'], text: string, rest: Partial<ValueView> = {}): ValueView => ({ type, text, expandable: false, ...rest });

/**
 * Finds the elements a selector matches in the panel, the ones the shadow roots of its components hold included.
 */
function all<Found extends Element = HTMLElement>(selector: string, root: ParentNode = panel.shadowRoot!): Found[] {
  return [...root.querySelectorAll<Found>(selector), ...Array.from(root.querySelectorAll('*')).flatMap(element => element.shadowRoot ? all<Found>(selector, element.shadowRoot) : [])];
}

/**
 * Finds the elements a selector matches whose text holds another one.
 */
const withText = (selector: string, text: string): HTMLElement[] => all(selector).filter(({ textContent }) => textContent.includes(text));

/**
 * Presses a key in an element.
 */
const press = (element: Element, key: string): boolean => element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));

const COUNTER: InspectedNode = {
  id: 2,
  name: 'x-counter',
  owners: [{
    name: 'Counter',
    kind: 'component',
    members: [
      { name: 'count', kind: 'signal', value: value('number', '1'), json: '1', readers: ['<x-counter> text', 'Counter.double'] },
      { name: 'open', kind: 'input', alias: 'opened', value: value('boolean', 'true'), json: 'true', readers: [] },
      { name: 'user', kind: 'signal', value: value('object', '{ name: "a" }', { expandable: true }), readers: [] },
      { name: 'changed', kind: 'event', readers: [] }
    ]
  }, { name: 'Tracked', kind: 'directive', members: [] }],
  effects: [{ kind: 'binding', label: 'text', sources: [{ name: 'Counter.double', value: value('number', '2'), sources: [{ name: 'Counter.count', value: value('number', '1'), sources: [] }] }] }],
  moreEffects: 1_200,
  providers: [{ name: 'root', providers: [{ token: 'Cart', kind: 'class', multi: false, hidden: false, created: true, value: value('object', 'Cart {}', { expandable: true }) }, { token: 'theme', kind: 'factory', multi: true, hidden: true, created: false }] }]
};

beforeEach(async () => {
  send.mockClear();
  store = new PanelStore(send);
  await provideRoot([{ token: PanelStore, value: store }]);
  panel = createFixture(XdtPanelComponent).element;
  store.receive({
    type: 'tree',
    nodes: [
      { id: 1, depth: 0, name: 'x-app', kind: 'component', state: 'rendered', directives: [] },
      { id: 2, depth: 1, name: 'x-counter', kind: 'component', state: 'hydrating', directives: ['Tracked'] },
      { id: 3, depth: 1, name: 'x-other', kind: 'custom', directives: [] }
    ],
    more: 4
  });
  await whenStable();
});

afterEach(() => {
  destroyFixtures();
  resetRoot();
});

describe('XdtPanelComponent', () => {
  it('says that no application answers until one does', async () => {
    expect(withText('.empty', 'No Xaendar application')).toHaveLength(0);
    destroyFixtures();
    resetRoot();
    await provideRoot([{ token: PanelStore, value: new PanelStore(send) }]);
    panel = createFixture(XdtPanelComponent).element;
    expect(withText('.empty', 'No Xaendar application')).toHaveLength(1);
  });

  it('chooses an element in the page, stops with Escape, and closes', async () => {
    all('.action')[0].click();
    store.receive({ type: 'picking', active: true });
    await whenStable();
    expect(all('.action')[0].getAttribute('aria-pressed')).toBe('true');
    press(document.body, 'Escape');
    expect(send.mock.calls).toEqual([[{ type: 'pick', active: true }], [{ type: 'pick', active: false }]]);

    store.receive({ type: 'picking', active: false });
    send.mockClear();
    press(document.body, 'Escape');
    expect(send).not.toHaveBeenCalled();
    all('.close')[0].click();
    document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyX', key: 'X', altKey: true, shiftKey: true }));
    expect(send.mock.calls).toEqual([[{ type: 'close' }], [{ type: 'close' }]]);
  });

  it('walks the tree, opens and closes its elements, searches it and shows each one in the page', async () => {
    expect(all('[role=treeitem]').map(row => row.textContent.replace(/\s+/g, ' ').trim())).toEqual(['▸x-app', 'x-counter@@Trackedhydrating', 'x-other']);
    expect(withText('.empty', '4 more elements')).toHaveLength(1);
    const tree = all('[role=tree]')[0];
    press(tree, 'ArrowDown');
    all('[role=treeitem]')[1].click();
    all('[role=treeitem]')[2].dispatchEvent(new MouseEvent('mouseenter'));
    tree.dispatchEvent(new MouseEvent('mouseleave'));
    expect(send.mock.calls).toEqual([[{ type: 'select', id: 1 }], [{ type: 'select', id: 2 }], [{ type: 'highlight', id: 3 }], [{ type: 'highlight', id: undefined }]]);

    store.receive({ type: 'inspected', node: { ...COUNTER, id: 1 } });
    await whenStable();
    expect(tree.getAttribute('aria-activedescendant')).toBe('node-1');
    press(tree, 'ArrowLeft');
    await whenStable();
    expect(all('[role=treeitem]')).toHaveLength(1);
    expect(all('[role=treeitem]')[0].getAttribute('aria-expanded')).toBe('false');
    press(tree, 'ArrowRight');
    press(tree, 'a');
    await whenStable();
    expect(all('[role=treeitem]')).toHaveLength(3);

    const search = all<HTMLInputElement>('.search')[0];
    search.value = 'tracked';
    search.dispatchEvent(new Event('input'));
    await whenStable();
    expect(all('[role=treeitem]')).toHaveLength(2);
    search.value = 'nothing';
    search.dispatchEvent(new Event('input'));
    await whenStable();
    expect(withText('.empty', 'Nothing matches')).toHaveLength(1);
  });

  it('brings the element selected in view, and leaves the tree where it is when its values change', async () => {
    const scroll = vi.spyOn(all<XdtTreeComponent>('xdt-tree')[0].drawn, 'scrollTo').mockReturnValue();
    store.receive({ type: 'inspected', node: COUNTER });
    await whenStable();
    expect(scroll).toHaveBeenCalledExactlyOnceWith(1, { block: 'nearest' });
    store.receive({ type: 'inspected', node: structuredClone(COUNTER) });
    await whenStable();
    expect(scroll).toHaveBeenCalledOnce();
    store.receive({ type: 'inspected', node: { ...COUNTER, id: 3 } });
    await whenStable();
    expect(scroll).toHaveBeenLastCalledWith(2, { block: 'nearest' });
  });

  it('opens the closed elements holding the one selected in the page, and no other', async () => {
    const nodes: TreeNode[] = [[1, 0], [2, 1], [3, 2], [4, 1], [5, 2]].map(([id, depth]) => ({ id, depth, name: `x-${id}`, kind: 'component', state: 'rendered', directives: [] }));
    store.receive({ type: 'tree', nodes, more: 0 });
    await whenStable();
    const [tree] = all<XdtTreeComponent>('xdt-tree');
    [4, 2, 1].forEach(id => tree.toggle(id));
    await whenStable();
    expect(all('[role=treeitem]')).toHaveLength(1);

    store.receive({ type: 'inspected', node: { ...COUNTER, id: 3 } });
    await whenStable();
    expect(all('[role=treeitem]').map(({ id }) => id)).toEqual(['node-1', 'node-2', 'node-3', 'node-4']);
    expect(all('[role=treeitem][aria-selected=true]').map(({ id }) => id)).toEqual(['node-3']);

    tree.toggle(1);
    store.receive({ type: 'inspected', node: { ...COUNTER, id: 3, name: 'x-changed' } });
    await whenStable();
    expect(all('[role=treeitem]')).toHaveLength(1);
  });

  it('draws the rows in view alone, telling the place of each one among the elements held by the same one', async () => {
    const nodes = Array.from({ length: 5000 }, (_, index) => ({ id: index + 1, depth: index ? 1 : 0, name: 'x-row', kind: 'component', state: 'rendered', directives: [] }) as const);
    store.receive({ type: 'tree', nodes, more: 0 });
    store.receive({ type: 'inspected', node: { ...COUNTER, id: 4000 } });
    await whenStable();
    const rows = all('[role=treeitem]');
    expect(rows.length).toBeLessThan(100);
    expect(['aria-level', 'aria-posinset', 'aria-setsize'].map(name => rows[2].getAttribute(name))).toEqual(['2', '2', '4999']);
    expect(all('[role=tree]')[0].hasAttribute('aria-activedescendant')).toBe(false);
  });

  it('shows the members, the effects and the providers of the element selected', async () => {
    store.receive({ type: 'inspected', node: COUNTER });
    await whenStable();
    expect(all('.name').filter(name => name.localName === 'span').map(({ textContent }) => textContent)).toEqual(expect.arrayContaining(['count', 'open', 'user', 'Cart']));
    expect(withText('.badge', 'input as opened')).toHaveLength(1);
    expect(withText('.readers', 'read by <x-counter> text, Counter.double')).toHaveLength(1);
    expect(all('.source').map(source => source.textContent.replace(/\s+/g, ' ').trim())).toEqual(['Counter.double 2', 'Counter.count 1']);
    expect(withText('.badge', '1201')).toHaveLength(1);
    expect(withText('.empty', '1200 more effects are not shown.')).toHaveLength(1);
    expect(withText('.badge', 'factory, one of many, hidden by a nearer one, not created yet')).toHaveLength(1);

    withText('button', 'Log the element')[0].click();
    withText('.log', 'log')[0].click();
    expect(send.mock.calls.map(([message]) => message)).toContainEqual({ type: 'log', path: [] });

    store.receive({ type: 'inspected', node: { id: 3, name: 'x-other', owners: [], effects: [], moreEffects: 0, providers: [] } });
    await whenStable();
    expect(withText('.empty', 'no component of Xaendar')).toHaveLength(1);
    expect(withText('.empty', 'No provider')).toHaveLength(1);
  });

  it('writes a signal, a boolean at once, and opens the members of a value', async () => {
    store.receive({ type: 'inspected', node: COUNTER });
    await whenStable();
    withText('.value--editable', 'true')[0].click();
    expect(send).toHaveBeenLastCalledWith({ type: 'write', path: ['0', 'open'], json: 'false' });

    all('button.arrow')[0].click();
    expect(send).toHaveBeenLastCalledWith({ type: 'expand', path: ['0', 'user'], open: true });

    const edit = async (text: string, key?: string): Promise<void> => {
      withText('.value--editable', '1')[0]?.click();
      await whenStable();
      const field = all<HTMLInputElement>('.field')[0];
      field.value = text;
      if (key) {
        press(field, key);
      } else {
        field.dispatchEvent(new Event('blur'));
      }

      await whenStable();
    };
    send.mockClear();
    await edit('nope', 'Enter');
    expect(all('.hint')).toHaveLength(1);
    // The panel is told the same element again while the user writes: the field stays
    store.receive({ type: 'inspected', node: structuredClone(COUNTER) });
    await whenStable();
    expect(all<HTMLInputElement>('.field')[0].value).toBe('nope');
    await edit('5');
    expect(send.mock.calls).toEqual([[{ type: 'write', path: ['0', 'count'], json: '5' }]]);
    expect(all('.field')).toHaveLength(0);
    await edit('6', 'Escape');
    expect(send).toHaveBeenCalledOnce();
    await edit('undefined', 'Enter');
    expect(send).toHaveBeenLastCalledWith({ type: 'write', path: ['0', 'count'] });
  });

  it('writes nothing when the field is left as it was, and keeps the text of the user while the application changes the value', async () => {
    const holding = (json: string): InspectedNode => ({ ...COUNTER, owners: [{ name: 'Counter', kind: 'component', members: [{ name: 'user', kind: 'signal', value: value('object', json), json, readers: [] }] }] });
    store.receive({ type: 'inspected', node: holding('{"name":"a"}') });
    await whenStable();
    send.mockClear();
    for (const leave of [(field: Element) => field.dispatchEvent(new Event('blur')), (field: Element) => press(field, 'Enter')]) {
      withText('.value--editable', '{"name":"a"}')[0].click();
      await whenStable();
      leave(all('.field')[0]);
      await whenStable();
      expect(all('.field')).toHaveLength(0);
    }

    expect(send).not.toHaveBeenCalled();
    withText('.value--editable', '{"name":"a"}')[0].click();
    await whenStable();
    const [field] = all<HTMLInputElement>('.field');
    field.value = '{"name":"c"}';
    store.receive({ type: 'inspected', node: holding('{"name":"b"}') });
    await whenStable();
    expect(field.value).toBe('{"name":"c"}');
    press(field, 'Enter');
    expect(send.mock.calls).toEqual([[{ type: 'write', path: ['0', 'user'], json: '{"name":"c"}' }]]);
  });

  it('records the updates, shows one with its causes and what ran, and what each component cost', async () => {
    store.tab.set('updates');
    await whenStable();
    all('.record')[0].click();
    expect(send).toHaveBeenLastCalledWith({ type: 'record', active: true });
    store.receive({ type: 'recording', active: true });
    await whenStable();
    expect(withText('.empty', 'Nothing was updated yet')).toHaveLength(1);

    const written: UpdateView = { id: 1, at: 1000, duration: 4, causes: [{ name: 'Counter.count', previous: '1', next: '2' }, { name: 'Counter.user', next: '{ status: "resolved" }' }], work: [{ kind: 'effect', owner: '<x-counter>', label: 'text', depth: 0, total: 4, self: 1 }, { kind: 'render', owner: '<x-row>', label: '', depth: 1, total: 3, self: 3 }], more: 2 };
    const added: UpdateView = { id: 2, at: 2000, duration: 1, causes: [], work: [{ kind: 'render', owner: '<x-late>', label: '', depth: 0, total: 1, self: 1 }], more: 0 };
    const profile = [{ owner: '', renders: 0, runs: 1, time: 1 }, { owner: '<x-counter>', renders: 1, runs: 2, time: 3 }];
    store.receive({ type: 'update', update: written, profile });
    store.receive({ type: 'update', update: added, profile });
    await whenStable();
    expect(all('.summary').map(({ textContent }) => textContent)).toEqual(['render <x-late>', 'Counter.count, Counter.user']);
    expect(all('.measure').map(({ style }) => style.width)).toEqual(['25%', '100%']);
    expect(all('tbody tr').map(row => Array.from(row.children, ({ textContent }) => textContent))).toEqual([['<x-counter>', '1', '2', '3.00 ms'], ['(no component)', '0', '1', '1.00 ms']]);

    all('.update')[1].click();
    await whenStable();
    expect(all('.cause').map(cause => cause.textContent.trim())).toEqual(['Counter.count 1 → 2', 'Counter.user { status: "resolved" }']);
    expect(all('.run').map(run => run.textContent.replace(/\s+/g, ' ').trim())).toEqual(['<x-counter> text4.00 ms, 1.00 ms its own', 'render <x-row>3.00 ms']);
    expect(withText('.muted', '2 more runs')).toHaveLength(1);
    all('.update')[0].click();
    await whenStable();
    expect(withText('.muted', 'No signal was written')).toHaveLength(1);

    withText('button', 'By component')[0].click();
    await whenStable();
    expect(all('table')).toHaveLength(1);
    withText('button', 'Clear')[0].click();
    await whenStable();
    expect([all('.update').length, all('table').length]).toEqual([0, 0]);
  });

  it('shows what the hydration found and the components waiting for it', async () => {
    store.receive({ type: 'mismatches', mismatches: [{ host: 'x-app', detail: 'a text differs' }] });
    await whenStable();
    expect(all('.count')[0].textContent).toBe('1');
    withText('.tab', 'Hydration')[0].click();
    await whenStable();
    expect(all('.line').map(line => line.textContent.trim())).toEqual(['<x-app> a text differs']);

    const [waiting] = withText('button', '<x-counter>');
    waiting.dispatchEvent(new MouseEvent('mouseenter'));
    waiting.dispatchEvent(new MouseEvent('mouseleave'));
    waiting.click();
    expect(send.mock.calls).toEqual([[{ type: 'highlight', id: 2 }], [{ type: 'highlight', id: undefined }], [{ type: 'select', id: 2 }]]);
    expect(store.tab()).toBe('components');
  });
});
