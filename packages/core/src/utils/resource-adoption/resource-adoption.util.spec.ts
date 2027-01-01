// @vitest-environment happy-dom
import { effect, resource, signal, type EffectOwner, type Resource, type ResourceLoaderContext } from '@xaendar/reactivity';
import { loadSignals } from '@xaendar/signals';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CustomElement } from '../../models/custom-element/custom-element';
import type { NodeStrategy } from '../../types/node-strategy.type';
import { _getComponentRuntime } from '../component-runtime/component-runtime.util';
import { _scope, EMPTY_LAYOUT } from '../context/context.util';
import { endHydration, runRetries, startHydration } from '../hydrating-components/hydrating-components.util';
import { _removeNode } from '../node-removal/node-removal.util';
import { _defineRender } from '../render-registry/render-registry.util';

loadSignals();

/**
 * Waits for the microtasks queued so far, the runs of the effects and the promises settled included.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * A promise the spec settles by hand.
 */
function deferred<Value>() {
  let resolve!: (value: Value) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<Value>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let counter = 0;
const disposers = new Array<Disposable>();

/**
 * Keeps a resource created without owner, disposed after the test.
 */
function standalone<Created extends Disposable>(created: Created): Created {
  disposers.push(created);
  return created;
}

afterEach(() => {
  for (const created of disposers.splice(0)) {
    created[Symbol.dispose]();
  }

  document.body.replaceChildren();
});

describe('resource of a component', () => {
  it('belongs to a component: loading once connected, kept while suspended, aborted once destroyed', async () => {
    const id = signal(1);
    const signals = new Array<AbortSignal>();
    const loads = new Array<ReturnType<typeof deferred<string>>>();
    const name = `x-resource-${counter++}`;
    class UserCard extends CustomElement {
      public readonly user = resource(() => id(), ({ abortSignal }) => {
        signals.push(abortSignal);
        const load = deferred<string>();
        loads.push(load);
        return load.promise;
      }, { owner: this });
    }
    _defineRender(UserCard, function (this: CustomElement, nodeStrategy: NodeStrategy) {
      return _scope(null, EMPTY_LAYOUT, nodeStrategy, this);
    });
    customElements.define(name, UserCard);

    const card = document.createElement(name) as UserCard;
    expect([card.user.status(), signals.length]).toEqual(['idle', 0]);
    document.body.append(card);
    expect([card.user.status(), signals.length]).toEqual(['loading', 1]);

    // Removed with the DOM APIs: suspended, it keeps loading and applies what comes
    card.remove();
    loads[0].resolve('Ada');
    await flush();
    expect([card.user(), signals[0].aborted]).toEqual(['Ada', false]);
    // Its params changing meanwhile load at its resumption only
    id.set(2);
    await flush();
    expect(signals.length).toBe(1);
    document.body.append(card);
    expect(signals.length).toBe(2);

    _removeNode(document.body, card);
    expect(signals[1].aborted).toBe(true);
  });
});

describe('adoptResource', () => {
  /**
   * Writes the transfer state of the resources a server would write into the page.
   */
  function transfer(values: Record<string, unknown[]>): void {
    const script = document.createElement('script');
    script.type = 'application/json';
    script.setAttribute('data-xd-state', '');
    script.textContent = JSON.stringify({ 'xaendar.resource': values });
    document.body.append(script);
  }

  /**
   * An owner whose effects run at once, as a component started.
   */
  function startedOwner(): EffectOwner {
    return { effect: (fn, options) => effect(fn, options) };
  }

  /**
   * Creates resources while their owner hydrates, as a component adopting the HTML of the server.
   */
  function hydrating<Created>(owner: EffectOwner, create: () => Created): Created {
    // Created by the first component, which sets it as the host of the resources
    _getComponentRuntime();
    startHydration(owner);
    try {
      return create();
    } finally {
      endHydration(owner);
    }
  }

  it('takes the value for the params another resource gives it, whatever their order, when its owner is about to render', () => {
    const loader = vi.fn(({ params }: ResourceLoaderContext<string>) => `loaded ${params}`);
    const create = () => {
      const starts = new Array<() => void>();
      // As a component, whose effects start once its fields hold every resource
      const owner: EffectOwner = { effect: (fn, options) => {
        starts.push(() => effect(fn, options));
        return () => undefined;
      } };
      const first = signal<string | undefined>(undefined);
      const last: Resource<string | undefined> = resource(() => middle(), loader, { owner, key: 'last' });
      const middle = resource(first, loader, { owner, key: 'middle' });
      hydrating(owner, () => {
        starts.forEach(start => start());
        first.set('1');
        runRetries(owner);
      });
      return [middle(), last()];
    };

    // A page holding no value of a server: nothing to run again before the microtask of the effects
    expect(create()).toEqual([undefined, undefined]);
    transfer({ middle: ['m'], last: ['l'] });
    expect(create()).toEqual(['m', 'l']);
    expect(loader).not.toHaveBeenCalled();
    // Of an owner not hydrating, a directive or a component created in the browser
    const owner = startedOwner();
    const id = signal<string | undefined>(undefined);
    const user = standalone(resource(id, loader, { owner, key: 'middle' }));
    id.set('2');
    runRetries(owner);
    expect(user.status()).toBe('idle');
  });

  it('starts from the value the server rendered it with while its owner hydrates, without calling its loader', async () => {
    transfer({ 'user:1': ['Ada'], failed: ['nobody', 'down'] });
    const loader = vi.fn(({ params }: ResourceLoaderContext<number>) => `user ${params}`);
    const owner = startedOwner();
    const [first, failed, again, unknown] = hydrating(owner, () => [
      standalone(resource(() => 1, loader, { owner, key: id => `user:${id}` })),
      standalone(resource(() => 1, loader, { owner, key: 'failed' })),
      // The entry stays: every component hydrating with the key reads it
      standalone(resource(() => 1, loader, { owner, key: 'user:1' })),
      // A key the server did not give
      standalone(resource(() => 2, loader, { owner, key: id => `user:${id}` }))
    ]);
    expect([first(), first.status(), failed(), failed.status(), (failed.error() as Error).message, again(), unknown(), loader.mock.calls.length]).toEqual(['Ada', 'resolved', 'nobody', 'error', 'down', 'Ada', 'user 2', 1]);
    // Retried as any error, by reload()
    failed.reload();
    expect([failed(), failed.status()]).toEqual(['user 1', 'resolved']);
  });

  it('loads its own once its owner is hydrated, in a component created in the browser and without owner', () => {
    transfer({ 'user:1': ['Ada'] });
    const loader = vi.fn(() => 'loaded');
    const hydrated = startedOwner();
    hydrating(hydrated, () => undefined);
    const later = standalone(resource(() => 1, loader, { owner: hydrated, key: 'user:1' }));
    const created = standalone(resource(() => 1, loader, { owner: startedOwner(), key: 'user:1' }));
    const ownerless = standalone(resource(() => 1, loader, { owner: null, key: 'user:1' }));
    expect([later(), created(), ownerless(), loader.mock.calls.length]).toEqual(['loaded', 'loaded', 'loaded', 3]);
  });

  it('takes a value only at its first run', async () => {
    transfer({ 'user:2': ['Bob'] });
    const id = signal(1);
    const pending = deferred<string>();
    const loader = vi.fn(({ params }: ResourceLoaderContext<number>) => params === 1 ? pending.promise : `user ${params}`);
    const owner = startedOwner();
    const user = hydrating(owner, () => {
      const user = standalone(resource(() => id(), loader, { owner, key: id => `user:${id}` }));
      expect(user.status()).toBe('loading');
      // Other params while its owner still hydrates: not the ones the server rendered it with
      id.set(2);
      return user;
    });
    await flush();
    // Loaded, never adopted: the run of user 1 settling later is dropped
    pending.resolve('Alice');
    await flush();
    expect([user(), user.status(), loader.mock.calls.length]).toEqual(['user 2', 'resolved', 2]);
  });

  it('finds its value in the transfer state of any root of the page', () => {
    transfer({ header: ['menu'] });
    transfer({ 'product:42': ['chair'], text: ['error', 'refused'] });
    const loader = vi.fn(() => 'loaded');
    const owner = startedOwner();
    const [header, product] = hydrating(owner, () => [
      standalone(resource(() => 1, loader, { owner, key: 'header' })),
      standalone(resource(() => 42, loader, { owner, key: id => `product:${id}` }))
    ]);
    expect([header(), product(), loader.mock.calls.length]).toEqual(['menu', 'chair', 0]);
  });

  it('loads the params whose key function gives undefined, never reading the page for them', () => {
    transfer({ undefined: ['stale'] });
    const loader = vi.fn(() => 'loaded');
    const owner = startedOwner();
    const user = hydrating(owner, () => standalone(resource(() => 1, loader, { owner, key: () => undefined })));
    expect([user(), loader.mock.calls.length]).toEqual(['loaded', 1]);
  });

  it('loads without a transfer state in the page', () => {
    const owner = startedOwner();
    const user = hydrating(owner, () => standalone(resource(() => 1, () => 'Ada', { owner, key: 'user' })));
    expect(user()).toBe('Ada');
  });
});
