// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CustomElement } from '../custom-element/custom-element';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { signal } = await import('../../signals/signal/signal');
const { ComponentFixture } = await import('./component-fixture');
const { resource } = await import('../../signals/resource/resource');
const { testResources } = await import('../../utils/resource-testing/resource-testing.util');

/**
 * An element standing for a component: the fixture reads only its DOM.
 */
type Host = HTMLElement & CustomElement & { readonly label: () => string };

/**
 * Creates the fixture of an element holding a shadow root with two buttons, or only children without one.
 */
const create = (shadow: boolean) => {
  const element = document.body.appendChild(document.createElement('x-fixture-host')) as unknown as Host;
  const root = shadow ? element.attachShadow({ mode: 'open' }) : element;
  root.innerHTML = '<button>a</button><button class="b">b</button>';
  const label = signal('Ada');
  const destroy = vi.fn();
  return { fixture: new ComponentFixture<Host>(element, new Map([['label', label]]), destroy), label, destroy };
};

afterEach(() => {
  document.body.replaceChildren();
});

describe('ComponentFixture', () => {
  it('queries the shadow root of the component', () => {
    const { fixture } = create(true);

    expect(fixture.query('button')!.textContent).toBe('a');
    expect(fixture.query<HTMLButtonElement>('.b')!.textContent).toBe('b');
    expect(fixture.query('input')).toBeNull();
    expect(fixture.queryAll('button').map(button => button.textContent)).toEqual(['a', 'b']);
    expect(fixture.queryAll<HTMLButtonElement>('.b')).toHaveLength(1);
  });

  it('queries the children of a component without shadow root', () => {
    const { fixture } = create(false);

    expect(fixture.query('.b')!.textContent).toBe('b');
    expect(fixture.queryAll('button')).toHaveLength(2);
  });

  it('writes the signals of the inputs given to createFixture', () => {
    const { fixture, label } = create(true);
    fixture.setInputs({ label: 'Grace' } as never);

    expect(label()).toBe('Grace');
  });

  it('throws for an input not given to createFixture, which is not bound', () => {
    const { fixture } = create(true);

    expect(() => fixture.setInputs({ size: 2 } as never)).toThrow('Input "size" was not given to createFixture: give it its first value in the inputs of the options');
  });

  it('waits for the work scheduled', async () => {
    const { fixture } = create(true);

    await expect(fixture.whenStable()).resolves.toBeUndefined();
  });

  it('waits for the resources loading unless told not to', async () => {
    testResources();
    const { fixture } = create(true);
    const pending = Promise.withResolvers<string>();
    const user = resource(() => 1, () => pending.promise);

    await fixture.whenStable({ resources: false });
    expect(user.status()).toBe('loading');
    const stable = fixture.whenStable();
    pending.resolve('Ada');
    await stable;
    expect(user()).toBe('Ada');
    user[Symbol.dispose]();
  });

  it('destroys the component, by destroy and at the end of a using block', () => {
    const { fixture, destroy } = create(true);
    fixture.destroy();
    {
      using _disposed = fixture;
    }

    expect(destroy).toHaveBeenCalledTimes(2);
  });
});
