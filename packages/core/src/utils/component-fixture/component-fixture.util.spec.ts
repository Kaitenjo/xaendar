// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { input } = await import('../../signals/input/input');
const { CustomElement } = await import('../../models/custom-element/custom-element');
const { _scope, EMPTY_LAYOUT } = await import('../context/context.util');
const { _defineRender } = await import('../render-registry/render-registry.util');
const { _registerFixture, createFixture, destroyFixtures } = await import('./component-fixture.util');
const { whenStable } = await import('../when-stable/when-stable.util');

/**
 * Component declaring an input, registered as `@WebComponent` does, with an empty render function.
 */
class Badge extends CustomElement {
  public readonly label = input<string>('none');
  public readonly size = input<number>(1);
}
Object.defineProperty(Badge, Symbol.for('Symbol.metadata'), { value: { selector: 'x-fixture-badge', aliasToAttribute: { label: 'label', size: 'size' } } });
_defineRender(Badge, () => _scope(null, EMPTY_LAYOUT));
customElements.define('x-fixture-badge', Badge);

/**
 * A class that is no component: `createComponent` refuses it.
 */
class NotAComponent extends CustomElement { }

afterEach(() => {
  destroyFixtures();
  document.body.replaceChildren();
});

describe('createFixture()', () => {
  it('mounts the component in a <div> of its own, removed along with it', () => {
    const fixture = createFixture(Badge);
    const target = fixture.element.parentElement!;

    expect(fixture.element).toBeInstanceOf(Badge);
    expect(target.tagName).toBe('DIV');
    expect(target.parentNode).toBe(document.body);
    expect(fixture.element.label()).toBe('none');

    fixture.destroy();
    expect(target.isConnected).toBe(false);
    expect(fixture.element.isConnected).toBe(false);
  });

  it('mounts the component in the target given, which stays', () => {
    const target = document.body.appendChild(document.createElement('section'));
    const fixture = createFixture(Badge, { target });

    expect(fixture.element.parentNode).toBe(target);

    fixture.destroy();
    expect(target.isConnected).toBe(true);
    expect(target.childNodes).toHaveLength(0);
  });

  it('binds the inputs given to signals, which setInputs writes', async () => {
    const fixture = createFixture(Badge, { inputs: { label: 'new', size: 2 } });

    expect(fixture.element.label()).toBe('new');
    expect(fixture.element.size()).toBe(2);

    fixture.setInputs({ size: 3 });
    await whenStable();
    expect(fixture.element.size()).toBe(3);
    expect(fixture.element.label()).toBe('new');
    // @ts-expect-error The value of an input has its type
    expect(() => fixture.setInputs({ size: 'large' })).not.toThrow();
  });

  it('listens to the events given while the fixture lives', () => {
    const click = vi.fn();
    const fixture = createFixture(Badge, { events: { click } });

    fixture.element.click();
    fixture.destroy();
    fixture.element.click();

    expect(click).toHaveBeenCalledOnce();
  });

  it('appends the content given to the component', () => {
    const content = document.createElement('span');
    const fixture = createFixture(Badge, { content: [content] });

    expect(content.parentNode).toBe(fixture.element);
  });

  it('removes its <div> when the creation throws, and leaves the target given', () => {
    const target = document.body.appendChild(document.createElement('section'));

    expect(() => createFixture(NotAComponent)).toThrow();
    expect(() => createFixture(NotAComponent, { target })).toThrow();
    expect(Array.from(document.body.children)).toEqual([target]);
  });

  it('destroys every fixture not destroyed yet, once', () => {
    const first = createFixture(Badge);
    const second = createFixture(Badge);
    second.destroy();
    const destroy = vi.spyOn(first, 'destroy');

    destroyFixtures();
    destroyFixtures();

    expect(destroy).toHaveBeenCalledOnce();
    expect(document.body.children).toHaveLength(0);
  });

  it('destroys every fixture when one throws as it is removed, its <div> removed and its bindings disposed, then throws the first error', async () => {
    customElements.define('x-fixture-throwing', class extends HTMLElement {
      public disconnectedCallback(): void {
        throw new Error('disconnected');
      }
    });
    const click = vi.fn();
    const first = createFixture(Badge, { inputs: { label: 'first' }, events: { click }, content: [document.createElement('x-fixture-throwing')] });
    createFixture(Badge, { content: [document.createElement('x-fixture-throwing')] });
    const last = createFixture(Badge);

    expect(() => destroyFixtures()).toThrow('disconnected');
    expect(last.element.isConnected).toBe(false);
    expect(document.body.children).toHaveLength(0);
    first.setInputs({ label: 'changed' });
    await whenStable();
    first.element.click();
    expect(first.element.label()).toBe('first');
    expect(click).not.toHaveBeenCalled();
  });
});

describe('_registerFixture()', () => {
  it('gives a component mounted by other code a fixture, which destroyFixtures destroys once', () => {
    const element = document.body.appendChild(document.createElement('x-fixture-badge') as InstanceType<typeof Badge>);
    const destroy = vi.fn(() => element.remove());
    const fixture = _registerFixture(element, destroy);

    expect(fixture.element).toBe(element);

    destroyFixtures();
    fixture.destroy();
    destroyFixtures();

    expect(destroy).toHaveBeenCalledOnce();
    expect(element.isConnected).toBe(false);
  });

  it('refuses to change the inputs, which no signal binds', () => {
    const element = document.body.appendChild(document.createElement('x-fixture-badge') as InstanceType<typeof Badge>);
    const fixture = _registerFixture(element, () => element.remove());

    expect(() => fixture.setInputs({ label: 'new' })).toThrow('x-fixture-badge was not mounted by createFixture, so no signal binds its inputs: set them by assigning its properties, as code outside Xaendar does');
  });
});
