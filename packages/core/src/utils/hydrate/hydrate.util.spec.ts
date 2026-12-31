// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { _EVENT_CONTRACT_KEY, _STREAM_EVENT, CLEANUP, HEADER, WAITS_FOR_HYDRATION } from '../../costants';
import type { _Context } from '../../types/context.type';
import type { HydrateBlock } from '../../types/hydrate-block.type';
import type { NodeStrategy } from '../../types/node-strategy.type';
import type { RenderElementEvent } from '../../types/render-element-event.type';
import { reportError } from '../report-error/report-error.util';

vi.mock('../report-error/report-error.util', () => ({ reportError: vi.fn() }));

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _scope, STRUCTURAL_LAYOUT, ELEMENT_LAYOUT, clear, getNodeStrategy, resumeScope, setNodeStrategy, suspendScope } = await import('../context/context.util');
const { ClaimNodes } = await import('../claim-nodes/claim-nodes.util');
const { CREATE_NODES } = await import('../create-nodes/create-nodes.util');
const { _renderElement } = await import('../render-element/render-element.util');
const { _renderText } = await import('../render-text/render-text.util');
const { _hydrate } = await import('./hydrate.util');
const { replayContractEvents } = await import('../hydration-triggers/hydration-triggers.util');
const { writeAttribute } = await import('../write-attribute/write-attribute.util');
const { signal } = await import('@xaendar/reactivity');

type Context = _Context;

const flush = () => new Promise<void>(resolve => setTimeout(resolve));

const createRoot = (nodeStrategy?: NodeStrategy) => _scope(null, STRUCTURAL_LAYOUT, nodeStrategy);

/**
 * A block rendering an element, with its listeners, through the strategy it receives.
 */
const block = (tagName: string, events?: RenderElementEvent[]) => vi.fn((parentNode: HTMLElement, parentContext: Context, anchor: Node | null, nodeStrategy: NodeStrategy) => {
  const context = _scope(parentContext, ELEMENT_LAYOUT, nodeStrategy);
  _renderElement(parentNode, context, anchor as Comment | null, { tagName, events, slot: HEADER });
  return context;
});

/**
 * A parent holding the HTML of the server.
 */
const parse = (html: string) => {
  const parent = document.body.appendChild(document.createElement('div'));
  parent.innerHTML = html;
  return parent;
};

beforeEach(() => {
  vi.mocked(reportError).mockClear();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('_hydrate', () => {
  describe('in a page rendered in the browser', () => {
    it('renders the content at once, whatever its triggers', () => {
      const parent = document.createElement('div');
      const ready = signal(false);

      _hydrate(parent, createRoot(), null, { triggers: ['interaction'], when: () => ready(), content: block('b') });

      expect(parent.innerHTML).toBe('<b></b><!--hydrate-->');
    });

    it('renders the content once its modules are loaded, or reports the error when they fail to load', async () => {
      const parent = document.createElement('div');
      let loaded!: () => void;
      const error = new Error('offline');

      _hydrate(parent, createRoot(), null, { triggers: ['visible'], load: () => new Promise<void>(resolve => loaded = resolve), content: block('b') });
      _hydrate(document.createElement('div'), createRoot(), null, { triggers: ['idle'], load: () => Promise.reject(error), content: block('i') });
      expect(parent.innerHTML).toBe('<!--hydrate-->');
      loaded();
      await flush();

      expect(parent.innerHTML).toBe('<b></b><!--hydrate-->');
      expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
    });

    it('does nothing once its context is destroyed while its modules load', async () => {
      const root = createRoot();
      const element = document.createElement('div');
      const content = block('b');
      let loaded!: () => void;
      let failed!: (error: Error) => void;
      _hydrate(element, root, null, { triggers: ['load'], load: () => new Promise<void>(resolve => loaded = resolve), content });
      _hydrate(element, root, null, { triggers: ['load'], load: () => new Promise<void>((_resolve, reject) => failed = reject), content });

      clear(root);
      loaded();
      failed(new Error('offline'));
      await flush();

      expect(content).not.toHaveBeenCalled();
      expect(reportError).not.toHaveBeenCalled();
    });

    it('removes the content with its context', () => {
      const parent = document.createElement('div');
      const root = createRoot();

      _hydrate(parent, root, null, { triggers: ['load'], content: block('b'), slot: HEADER });
      clear(root);

      expect(parent.innerHTML).toBe('');
    });

    it('renders the last block of its parent without anchor, appending the content', () => {
      const parent = document.createElement('div');
      parent.appendChild(document.createElement('i'));
      const root = createRoot();
      const nodeBlock = vi.spyOn(CREATE_NODES, 'block');
      const content = block('b');

      _hydrate(parent, root, null, { triggers: ['interaction'], content, last: true });

      expect(nodeBlock).toHaveBeenCalledExactlyOnceWith(root, parent, null, 'hydrate', 'xd-h', true, undefined);
      expect(parent.innerHTML).toBe('<i></i><b></b>');
      expect(content.mock.calls[0][2]).toBeNull();
    });
  });

  describe('in a page rendered on the server', () => {
    it('adopts the content of the last block of its parent, which the server closes with no marker, once a trigger fires', async () => {
      const parent = parse('<p></p><!--xd-h--><button>x</button>');
      const button = parent.querySelector('button')!;
      const clicks = vi.fn();
      const root = createRoot(new ClaimNodes('x-host'));
      const content = block('button', [{ name: 'click', handler: clicks }]);
      _renderElement(parent, root, null, { tagName: 'p' });

      _hydrate(parent, root, null, { triggers: ['interaction'], content, last: true });
      expect(parent.innerHTML).toBe('<p></p><button>x</button>');
      button.click();
      await flush();

      expect(content.mock.calls[0][2]).toBeNull();
      expect(parent.querySelector('button')).toBe(button);
      expect(clicks).toHaveBeenCalledOnce();
      expect(parent.innerHTML).toBe('<p></p><button>x</button>');
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('keeps the nodes other code appended after the last block of its parent while it waited, removing only what the server rendered and it does not adopt', async () => {
      const parent = parse('<p></p><!--xd-h--><button>x</button><i>stale</i>');
      const button = parent.querySelector('button')!;
      const root = createRoot(new ClaimNodes('x-host'));
      _renderElement(parent, root, null, { tagName: 'p' });

      _hydrate(parent, root, null, { triggers: ['interaction'], content: block('button'), last: true });
      const aside = parent.appendChild(document.createElement('aside'));
      button.click();
      await flush();

      expect(parent.innerHTML).toBe('<p></p><button>x</button><aside></aside>');
      expect(parent.lastChild).toBe(aside);
    });

    it('creates the content of the last block of its parent at the end of the parent when the server rendered it empty', async () => {
      const parent = parse('<p></p><!--xd-h-->');
      const root = createRoot(new ClaimNodes('x-host'));
      _renderElement(parent, root, null, { tagName: 'p' });

      _hydrate(parent, root, null, { triggers: ['load'], content: block('b'), last: true });
      await flush();

      expect(parent.innerHTML).toBe('<p></p><b></b>');
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('leaves the content inert, recording the events on it, until a trigger fires, then adopts its nodes and replays the events', async () => {
      const parent = parse('<p></p><!--xd-h--><button>x</button><!--/xd-h--><i></i>');
      const button = parent.querySelector('button')!;
      const clicks = new Array<Event>();
      const root = createRoot(new ClaimNodes('x-host'));
      _renderElement(parent, root, null, { tagName: 'p' });

      _hydrate(parent, root, null, { triggers: ['idle'], content: block('button', [{ name: 'click', handler: (_context, event) => clicks.push(event) }]) });
      _renderElement(parent, root, null, { tagName: 'i' });
      button.click();
      expect(clicks).toHaveLength(0);
      await new Promise(resolve => setTimeout(resolve, 20));

      expect(parent.querySelector('button')).toBe(button);
      expect(clicks).toHaveLength(1);
      expect(parent.innerHTML).toBe('<p></p><button>x</button><!--/xd-h--><i></i>');
      expect(console.warn).not.toHaveBeenCalled();
      // Hydrated, the scope holds neither the block nor what stops the recording
      expect(root[CLEANUP]).toBeNull();
    });

    it('reports the error of a content throwing while it adopts the nodes, and stops recording the events, replaying them', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const button = parent.querySelector('button')!;
      const clicks = vi.fn();
      parent.addEventListener('click', clicks);
      const root = createRoot(new ClaimNodes('x-host'));
      const error = new Error('label');

      _hydrate(parent, root, null, { triggers: ['interaction'], content: () => { throw error; } });
      button.click();
      expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
      await flush();
      expect(clicks).toHaveBeenCalledOnce();
      button.click();

      expect(clicks).toHaveBeenCalledTimes(2);
      expect(root[CLEANUP]).toBeNull();
    });

    it('writes the open of the <details> a content throwing adopted last, from then on', async () => {
      const parent = parse('<!--xd-h--><details></details><!--/xd-h-->');
      const details = parent.querySelector('details')!;
      const content: HydrateBlock['content'] = (parentNode, context, _, strategy) => {
        strategy.element(context, parentNode, 'details');
        throw new Error('label');
      };

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['load'], content });
      await flush();
      writeAttribute(details, 'open', true);

      expect(details.open).toBe(true);
    });

    it('gets the nodes of the content as the component holding it does, once it adopted them', async () => {
      const parent = parse('<!--xd-h--><b></b><!--/xd-h-->');
      const root = createRoot(new ClaimNodes('x-host'));
      const content = block('b');

      _hydrate(parent, root, null, { triggers: ['load'], content });
      setNodeStrategy(root, CREATE_NODES);
      await flush();

      expect(getNodeStrategy(content.mock.results[0].value as _Context)).toBe(CREATE_NODES);
    });

    it('creates the content where the server rendered no block, with a warning', () => {
      const parent = parse('<i></i>');

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['interaction'], content: block('b') });

      expect(parent.innerHTML).toBe('<b></b><!--hydrate--><i></i>');
      expect(console.warn).toHaveBeenCalledWith('Xaendar: the server rendered in <x-host> <i> where the browser renders <!--xd-h-->, which it creates, as what follows it');
    });

    it('hydrates at the first interaction, which is replayed with the next ones, loading the modules first', async () => {
      const host = document.body.appendChild(document.createElement('x-host'));
      const shadowRoot = host.attachShadow({ mode: 'open' });
      shadowRoot.innerHTML = '<!--xd-h--><button>x</button><!--/xd-h-->';
      const clicks = vi.fn();
      const load = vi.fn(() => Promise.resolve());

      _hydrate(shadowRoot as unknown as HTMLElement, createRoot(new ClaimNodes('x-host')), null, { triggers: ['interaction'], load, content: block('button', [{ name: 'click', handler: clicks }]) });
      shadowRoot.querySelector('button')!.click();
      shadowRoot.querySelector('button')!.click();
      expect(load).toHaveBeenCalledOnce();
      await flush();

      expect(clicks).toHaveBeenCalledTimes(2);
    });

    it('hydrates for an interaction the event contract recorded before the runtime was there, replaying it', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const button = parent.querySelector('button')!;
      const clicks = vi.fn();
      const stop = vi.fn();
      window[_EVENT_CONTRACT_KEY] = { events: [{ event: new MouseEvent('click', { bubbles: true }), target: button, path: [button, parent, document.body, document, window] }], stops: [stop], add: () => undefined };
      const content = block('button', [{ name: 'click', handler: clicks }]);

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['interaction'], content });
      expect(stop).toHaveBeenCalledOnce();
      expect(content).not.toHaveBeenCalled();
      await flush();

      expect(content).toHaveBeenCalledOnce();
      expect(clicks).toHaveBeenCalledOnce();
    });

    it('disarms its triggers while the component holding it is suspended, and arms them again as it resumes', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const content = block('button');
      const root = createRoot(new ClaimNodes('x-host'));
      _hydrate(parent, root, null, { triggers: ['hover'], content });

      suspendScope(root);
      parent.querySelector('button')!.dispatchEvent(new Event('mouseover', { bubbles: true }));
      await flush();
      expect(content).not.toHaveBeenCalled();

      resumeScope(root);
      parent.querySelector('button')!.dispatchEvent(new Event('mouseover', { bubbles: true }));
      await flush();
      expect(content).toHaveBeenCalledOnce();

      // Fired, it arms nothing more
      suspendScope(root);
      resumeScope(root);
      parent.querySelector('button')!.dispatchEvent(new Event('mouseover', { bubbles: true }));
      await flush();
      expect(content).toHaveBeenCalledOnce();
    });

    it('stops the bindings of the content rendered after the one that destroys the component', async () => {
      const root = createRoot(new ClaimNodes('x-host'));
      const label = signal('a');
      const read = vi.fn(() => label());
      const content = (parentNode: HTMLElement, parentContext: Context, anchor: Node | null, nodeStrategy: NodeStrategy) => {
        const context = _scope(parentContext, STRUCTURAL_LAYOUT, nodeStrategy);
        clear(root, false);
        _renderElement(parentNode, context, anchor as Comment | null, { tagName: 'p', slot: HEADER, children: (element, elementContext) => {
            _renderText(element as HTMLElement, elementContext, { value: read }, null);
            return undefined;
          } });
        return context;
      };
      _hydrate(parse('<!--xd-h--><p>a</p><!--/xd-h-->'), root, null, { triggers: ['load'], load: () => Promise.resolve(), content });
      await flush();
      expect(read).toHaveBeenCalledOnce();

      label.set('b');
      await flush();
      expect(read).toHaveBeenCalledOnce();
    });

    it('suspends the content adopting the nodes of the server while the component holding it is suspended, until it resumes', async () => {
      const parent = parse('<!--xd-h--><p>a</p><!--/xd-h-->');
      const root = createRoot(new ClaimNodes('x-host'));
      const label = signal('a');
      const read = vi.fn(() => label());
      const pending = Promise.withResolvers<void>();
      const content = (parentNode: HTMLElement, parentContext: Context, anchor: Node | null, nodeStrategy: NodeStrategy) => {
        const context = _scope(parentContext, STRUCTURAL_LAYOUT, nodeStrategy);
        _renderElement(parentNode, context, anchor as Comment | null, { tagName: 'p', slot: HEADER, children: (element, elementContext) => {
            _renderText(element as HTMLElement, elementContext, { value: read }, null);
            return undefined;
          } });
        return context;
      };
      _hydrate(parent, root, null, { triggers: ['load'], load: () => pending.promise, content });
      await flush();

      suspendScope(root);
      pending.resolve();
      await flush();
      expect(read).toHaveBeenCalled();
      read.mockClear();
      label.set('b');
      await flush();
      expect(read).not.toHaveBeenCalled();

      resumeScope(root);
      await flush();
      expect(parent.querySelector('p')!.textContent).toBe('b');
    });

    it('arms no trigger as the component resumes for a block rendered in the browser waiting for its modules', async () => {
      const parent = parse('');
      const root = createRoot();
      let loaded: () => void = () => undefined;
      const load = vi.fn(() => new Promise<void>(resolve => { loaded = resolve; }));
      const content = block('b');
      _hydrate(parent, root, null, { triggers: ['hover'], load, content });

      suspendScope(root);
      resumeScope(root);
      loaded();
      await flush();

      expect(load).toHaveBeenCalledOnce();
      expect(content).toHaveBeenCalledOnce();
    });

    it('hydrates when the pointer moves over the content', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const overs = vi.fn();
      const content = block('button', [{ name: 'mouseover', handler: overs }]);

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['hover'], content });
      expect(content).not.toHaveBeenCalled();
      parent.querySelector('button')!.dispatchEvent(new Event('mouseover', { bubbles: true }));
      await flush();
      overs.mockClear();
      parent.querySelector('button')!.dispatchEvent(new Event('mouseover', { bubbles: true }));

      expect(content).toHaveBeenCalledOnce();
      expect(overs).toHaveBeenCalledOnce();
    });

    it('loads the modules once a trigger following prefetch fires, the trigger hydrating the content waiting for the same load', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const load = vi.fn(() => Promise.resolve());
      const content = block('button');
      const soon = signal(false);

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['interaction'], prefetch: ['load'], prefetchWhen: () => soon(), load, content });
      await flush();
      expect(load).toHaveBeenCalledOnce();
      expect(content).not.toHaveBeenCalled();
      soon.set(true);
      parent.querySelector('button')!.click();
      await flush();

      expect(load).toHaveBeenCalledOnce();
      expect(content).toHaveBeenCalledOnce();
    });

    it('prefetches at the first interaction with prefetch interaction, the expression of the when following prefetch too', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const other = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const load = vi.fn(() => Promise.resolve());
      const otherLoad = vi.fn(() => Promise.resolve());
      const soon = signal(false);

      const content = block('button');

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: [{ kind: 'timer', delay: 100000 }], prefetch: ['interaction'], load, content });
      _hydrate(other, createRoot(new ClaimNodes('x-host')), null, { triggers: [{ kind: 'timer', delay: 100000 }], prefetchWhen: () => soon(), load: otherLoad, content });
      parent.querySelector('button')!.click();
      soon.set(true);
      await flush();

      expect(load).toHaveBeenCalledOnce();
      expect(otherLoad).toHaveBeenCalledOnce();
      expect(content).not.toHaveBeenCalled();
    });

    it('reports nothing when the prefetch fails, the trigger hydrating the content reporting the error', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const failure = new Error('offline');

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['interaction'], prefetch: ['load'], load: () => Promise.reject(failure), content: block('button') });
      await flush();
      expect(reportError).not.toHaveBeenCalled();
      parent.querySelector('button')!.click();
      await flush();

      expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
    });

    it('loads the modules again at the trigger hydrating the content once the prefetch failed', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const load = vi.fn(() => Promise.resolve()).mockRejectedValueOnce(new Error('offline'));
      const content = block('button');

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['interaction'], prefetch: ['load'], load, content });
      await flush();
      parent.querySelector('button')!.click();
      await flush();

      expect(load).toHaveBeenCalledTimes(2);
      expect(content).toHaveBeenCalledOnce();
      expect(reportError).not.toHaveBeenCalled();
    });

    it('reports the error of a prefetch failing once the trigger hydrating the content waits for it', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const pending = Promise.withResolvers<void>();
      const load = vi.fn(() => pending.promise);
      const failure = new Error('offline');

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['interaction'], prefetch: ['load'], load, content: block('button') });
      await flush();
      parent.querySelector('button')!.click();
      pending.reject(failure);
      await flush();

      expect(load).toHaveBeenCalledOnce();
      expect(reportError).toHaveBeenCalledExactlyOnceWith(failure);
    });

    it('waits for the browser to be idle in place of visible and interaction when the server rendered no element, without warnings for what changed meanwhile', async () => {
      const parent = parse('<!--xd-h-->text<!--/xd-h-->');
      const content = block('b');

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['visible', 'interaction'], content });
      expect(content).not.toHaveBeenCalled();
      await flush();

      expect(parent.innerHTML).toBe('<b></b><!--/xd-h-->');
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('adopts an empty content, keeping the triggers that watch no element, and creates what the browser renders without warnings', async () => {
      const parent = parse('<!--xd-h--><!--/xd-h-->');

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['interaction', 'load'], content: block('b') });
      await flush();

      expect(parent.innerHTML).toBe('<b></b><!--/xd-h-->');
      expect(console.warn).not.toHaveBeenCalled();
    });

    it('leaves the content as plain HTML with never: its events are not stopped, its modules not loaded, its nodes owned by the context', async () => {
      const parent = parse('<!--xd-h--><a href="#x">x</a><!--/xd-h--><i></i>');
      const link = parent.querySelector('a')!;
      const clicks = vi.fn((event: Event) => event.preventDefault());
      parent.addEventListener('click', clicks);
      const root = createRoot(new ClaimNodes('x-host'));
      const load = vi.fn(() => Promise.resolve());
      const content = block('a');

      _hydrate(parent, root, null, { triggers: ['never'], load, content, slot: HEADER, track: true });
      _renderElement(parent, root, null, { tagName: 'i' });
      link.click();
      await new Promise(resolve => setTimeout(resolve, 20));

      expect(clicks).toHaveBeenCalledOnce();
      expect(load).not.toHaveBeenCalled();
      expect(content).not.toHaveBeenCalled();
      expect(parent.querySelector('a')).toBe(link);
      expect(console.warn).not.toHaveBeenCalled();

      clear(root);

      expect(parent.querySelector('a')).toBeNull();
    });

    it('replays to the listeners outside it an event of the contract going through a component of the content with never, which never hydrates', async () => {
      const parent = parse('<!--xd-h--><p><x-inner></x-inner></p><!--/xd-h-->');
      const inner = parent.querySelector('x-inner')!;
      Object.assign(inner, { [WAITS_FOR_HYDRATION]: () => true });
      window[_EVENT_CONTRACT_KEY] = { events: [{ event: new MouseEvent('click', { bubbles: true }), target: inner, path: [inner, inner.parentNode!, parent, document.body, document, window] }], stops: [], add: () => undefined };
      const clicks = vi.fn();
      parent.addEventListener('click', clicks);

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['never'], content: block('p') });
      replayContractEvents();
      await flush();

      expect(clicks).toHaveBeenCalledOnce();
    });

    it('renders the content in the browser with never, where the server rendered no block', () => {
      const parent = document.createElement('div');

      _hydrate(parent, createRoot(), null, { triggers: ['never'], content: block('b') });

      expect(parent.innerHTML).toBe('<b></b><!--hydrate-->');
    });

    it('records no event when only when triggers it, and hydrates once its expression is truthy', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const button = parent.querySelector('button')!;
      const ready = signal(false);
      const clicks = vi.fn();
      parent.addEventListener('click', clicks);

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: [], when: () => ready(), content: block('button') });
      button.click();
      expect(clicks).toHaveBeenCalledOnce();
      ready.set(true);
      await flush();
      ready.set(false);
      ready.set(true);
      await flush();

      expect(parent.querySelector('button')).toBe(button);
      expect(clicks).toHaveBeenCalledOnce();
    });

    it('reports the error when the modules fail to load, and loads them again at the next interaction, replaying it with the state of the fields', async () => {
      const parent = parse('<!--xd-h--><form><input><button>x</button></form><!--/xd-h-->');
      const error = new Error('offline');
      const load = vi.fn(() => Promise.reject(error));
      const content = block('form');
      const events = new Array<string>();
      parent.addEventListener('click', () => events.push('click'));
      parent.addEventListener('input', () => events.push('input'));

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['load'], load, content });
      parent.querySelector('input')!.dispatchEvent(new Event('input', { bubbles: true }));
      parent.querySelector('button')!.click();
      await flush();
      await flush();
      expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
      expect(load).toHaveBeenCalledOnce();

      // Still offline
      parent.querySelector('button')!.click();
      await flush();
      expect(reportError).toHaveBeenCalledTimes(2);
      expect(content).not.toHaveBeenCalled();
      expect(events).toEqual([]);

      load.mockImplementation(() => Promise.resolve() as Promise<never>);
      parent.querySelector('button')!.click();
      parent.querySelector('button')!.click();
      await flush();
      expect(load).toHaveBeenCalledTimes(3);
      expect(content).toHaveBeenCalledOnce();
      expect(events).toEqual(['input', 'click', 'click']);
      expect(parent.querySelector('form')).not.toBeNull();
    });

    it('keeps the click of a checkbox and of a radio button when the modules fail to load, which tells their state, and drops the others', async () => {
      const parent = parse('<!--xd-h--><p><input type="checkbox"><input type="radio"><input><button>x</button></p><!--/xd-h-->');
      const load = vi.fn(() => Promise.reject(new Error('offline')));
      const [checkbox, radio, text] = Array.from(parent.querySelectorAll('input'));
      const button = parent.querySelector('button')!;
      const clicked = new Array<EventTarget | null>();
      parent.addEventListener('click', event => clicked.push(event.target));

      _hydrate(parent, createRoot(new ClaimNodes('x-host')), null, { triggers: ['interaction'], load, content: block('p') });
      [checkbox, radio, text, button].forEach(element => element.click());
      await flush();
      await flush();
      load.mockImplementation(() => Promise.resolve() as Promise<never>);
      button.click();
      await flush();

      expect(clicked).toEqual([checkbox, radio, button]);
      expect(checkbox.checked).toBe(true);
    });

    it('waits for an interaction once the modules fail to load with only when triggering it, whose events were not recorded', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const load = vi.fn(() => Promise.reject(new Error('offline')));
      const content = block('button');
      const clicks = vi.fn();
      parent.addEventListener('click', clicks);
      const root = createRoot(new ClaimNodes('x-host'));

      _hydrate(parent, root, null, { triggers: [], when: () => true, load, content });
      await flush();
      await flush();
      load.mockImplementation(() => Promise.resolve() as Promise<never>);
      parent.querySelector('button')!.click();
      expect(clicks).not.toHaveBeenCalled();
      await flush();

      expect(content).toHaveBeenCalledOnce();
      expect(clicks).toHaveBeenCalledOnce();
    });

    it.each([true, false])('follows the parts of a streamed page swapped among its nodes, its triggers and its events with them (track: %s)', async track => {
      vi.spyOn(document, 'readyState', 'get').mockReturnValue('loading');
      const parent = parse('<!--xd-h--><!--xd-a--><i>loading</i><!--/xd-a--><p></p><!--/xd-h-->');
      const content = block('b');
      const root = createRoot(new ClaimNodes('x-host'));
      _hydrate(parent, root, null, { triggers: ['interaction'], container: 0, ...(track && { track }), content });
      const [marker, loading] = Array.from(parent.childNodes);
      const part = document.createElement('b');
      loading.replaceWith(part);

      // A part of another place changes nothing
      document.dispatchEvent(new CustomEvent(_STREAM_EVENT, { detail: { marker: document.createComment(''), removed: [], added: [] } }));
      document.dispatchEvent(new CustomEvent(_STREAM_EVENT, { detail: { marker, removed: [loading], added: [part] } }));
      expect(content).not.toHaveBeenCalled();
      part.click();

      expect(content).toHaveBeenCalledOnce();
    });

    it('records nothing more once the context is destroyed while it waits to load the modules again', async () => {
      const parent = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const button = parent.querySelector('button')!;
      const load = vi.fn(() => Promise.reject(new Error('offline')));
      const root = createRoot(new ClaimNodes('x-host'));
      _hydrate(parent, root, null, { triggers: [], when: () => true, load, content: block('button') });
      await flush();
      await flush();

      clear(root);
      button.click();

      expect(load).toHaveBeenCalledOnce();
    });

    it('does nothing once its context is destroyed, removing the nodes of the server before the content adopts them, and only then', async () => {
      const waiting = parse('<!--xd-h--><button>x</button>a<!--/xd-h-->');
      const root = createRoot(new ClaimNodes('x-host'));
      const content = block('button');
      _hydrate(waiting, root, null, { triggers: ['idle'], content, slot: HEADER, track: true });
      clear(root);
      await flush();
      expect(waiting.innerHTML).toBe('');
      expect(content).not.toHaveBeenCalled();

      const hydrated = parse('<!--xd-h--><button>x</button><!--/xd-h-->');
      const other = createRoot(new ClaimNodes('x-host'));
      _hydrate(hydrated, other, null, { triggers: ['load'], content: block('button'), slot: HEADER, track: true });
      await flush();
      clear(other);
      expect(hydrated.innerHTML).toBe('');
    });
  });
});
