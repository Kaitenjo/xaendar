// @vitest-environment happy-dom
import type { Constructor } from '@xaendar/types';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { CLEANUP, IS_SUSPENDED } from '../../costants';
import type { Aliased } from '../../signals/types/aliased.type';
import type { InputSignal } from '../../signals/types/input-signal.type';
import type { ModelSignal } from '../../signals/types/model-signal.type';
import type { _Context } from '../../types/context.type';
import { _enableHostDirectives } from '../enable-host-directives/enable-host-directives.util';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { input } = await import('../../signals/input/input');
const { createModelPrototype, model } = await import('../../signals/model/model');
const { computed, effect, signal } = await import('@xaendar/reactivity');
const { CreatedComponent } = await import('../../models/created-component/created-component');
const { CustomDirective } = await import('../../models/custom-directive/custom-directive');
// The components of this spec are not compiled by the plugin, which installs what applies their host directives
_enableHostDirectives();
const { CustomElement } = await import('../../models/custom-element/custom-element');
const { Output } = await import('../../models/output/output');
const { StructuralDirective } = await import('../../models/structural-directive/structural-directive');
const { _scope, forEachChild, EMPTY_LAYOUT, STRUCTURAL_LAYOUT, clear, moveTo, resumeScope, suspendScope } = await import('../context/context.util');
const { _try } = await import('../try/try.util');
const { _defineRender } = await import('../render-registry/render-registry.util');
const { _createComponent, _setCreatedInputs } = await import('./create-component.util');
const { createComponent } = await import('../component-creation/component-creation.util');
const { _removeNode } = await import('../node-removal/node-removal.util');

/**
 * The scopes a scope holds: the ones of its containers, then the ones of the components created in code among its
 * cleanups.
 */
function childrenOf(context: _Context): _Context[] {
  const children = new Array<_Context>();
  forEachChild(context, (child, list) => list.push(child), children);
  const cleanup = context[CLEANUP];
  const cleanups = Array.isArray(cleanup) ? cleanup : cleanup ? [cleanup] : [];
  for (let i = 0; i < cleanups.length; i++) {
    const item = cleanups[i];
    if (item instanceof CreatedComponent) {
      children.push(item.context);
    }
  }

  return children;
}

const flush = () => new Promise<void>(resolve => queueMicrotask(resolve));

let counter = 0;

/**
 * Registers a component class as `@WebComponent` does, with an empty render function.
 */
function define<T extends Constructor<InstanceType<typeof CustomElement>>>(klass: T): T {
  const selector = `x-created-${counter++}`;
  Object.defineProperty(klass, Symbol.for('Symbol.metadata'), { value: { selector } });
  _defineRender(klass, () => _scope(null, EMPTY_LAYOUT));
  customElements.define(selector, klass);
  return klass;
}

/**
 * Component declaring two models, one aliased.
 */
const Picker = define(class Picker extends CustomElement {
  public readonly value: ModelSignal<number> = model<number>(createModelPrototype(0, { name: 'valueChange', event: undefined, equals: Object.is }), this, undefined);
  public readonly checked = model<boolean>(createModelPrototype(false, { name: 'onChange', event: undefined, equals: Object.is }), this, undefined) as Aliased<ModelSignal<boolean>, 'on'>;
});

const Card = define(class Card extends CustomElement {
  public readonly heading = input<string>('default heading');
  public readonly count = input<number>(0);
  public readonly mode = input<'compact' | 'wide'>('wide');
  public readonly size = input<number, string>(0, { transform: value => Number(value) });
  public readonly double = computed(() => this.count() * 2);
  public readonly changed = new Output<number>((value, _options?) => { this.dispatchEvent(new CustomEvent('changed', { detail: value })); });
  public readonly closed = new Output(() => { this.dispatchEvent(new CustomEvent('closed')); });
  public readonly headingOnInit = new Array<string>();
  public readonly destroyed = vi.fn();

  public onInit(): void {
    this.headingOnInit.push(this.heading());
  }

  public onDestroy(): void {
    this.destroyed();
  }
});

/**
 * Directive recording its instances, whether its element is mounted when it starts and its destruction.
 */
class Tooltip extends CustomDirective {
  public static readonly instances = new Array<Tooltip>();

  public readonly text = input<string>('');
  public readonly toggled = new Output<boolean>((value, _options?) => { this.dispatchEvent(new CustomEvent('toggled', { detail: value })); });
  public readonly destroyed = vi.fn();
  public mounted?: boolean;
  public children?: number;

  constructor() {
    super();
    Tooltip.instances.push(this);
  }

  public onInit(): void {
    this.mounted = this.element.isConnected;
    this.children = this.element.childNodes.length;
  }

  public onDestroy(): void {
    this.destroyed();
  }
}

/**
 * Structural directive, which `createComponent` can't apply.
 */
class Visible extends StructuralDirective {
  public shouldRender(): boolean {
    return true;
  }
}

const lastTooltip = () => Tooltip.instances.at(-1)!;

/**
 * Component declaring a required input, as `@Property.required` registers it in the metadata of the class.
 */
const Profile = define(class Profile extends CustomElement {
  public readonly name = input<string>('');
});
Object.assign((Profile as unknown as Record<symbol, object>)[Symbol.for('Symbol.metadata')], { requiredInputs: new Set(['name']) });

/**
 * Component whose inputs declare aliases, the name of the property of one being the alias of the other, as `@Property`
 * registers them in the metadata of the class.
 */
const Crossed = define(class Crossed extends CustomElement {
  public readonly internalValue = input<string>('internal') as Aliased<InputSignal<string>, 'value'>;
  public readonly value = input<number, string>(0, { transform: text => Number(text) }) as Aliased<InputSignal<number, string>, 'initialValue'>;
});
Object.assign((Crossed as unknown as Record<symbol, object>)[Symbol.for('Symbol.metadata')], { aliasToAttribute: { value: 'internalValue', initialValue: 'value' } });

/**
 * Directive whose input declares an alias.
 */
class Hint extends CustomDirective {
  public static last?: Hint;

  public readonly text = input<string>('') as Aliased<InputSignal<string>, 'hint'>;

  constructor() {
    super();
    Hint.last = this;
  }
}
Object.defineProperty(Hint, Symbol.for('Symbol.metadata'), { value: { aliasToAttribute: { hint: 'text' } } });

/**
 * Component exposing the input of a host directive under another name, as `@WebComponent` registers it in the metadata
 * of the class.
 */
const Tipped = define(class Tipped extends CustomElement { });
Object.assign((Tipped as unknown as Record<symbol, object>)[Symbol.for('Symbol.metadata')], { hostDirectives: [{ directive: Hint, properties: [{ name: 'hint', alias: 'tip' }] }] });

/**
 * Component declaring an input and an output next to a member typed `any`, which matches every conditional type.
 */
const Loose = define(class Loose extends CustomElement {
  public readonly label = input<string>('');
  public readonly picked = new Output<number>((value, _options?) => { this.dispatchEvent(new CustomEvent('picked', { detail: value })); });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public data: any;
});

/**
 * Directive declaring a required input.
 */
class Label extends CustomDirective {
  public readonly text = input<string>('');
}
Object.defineProperty(Label, Symbol.for('Symbol.metadata'), { value: { requiredInputs: new Set(['text']) } });

/**
 * The context of the component or of the directive creating the components: never cleared, unless a test does.
 */
const root = _scope(null, EMPTY_LAYOUT);
const owner = () => root;

describe('_createComponent', () => {
  it('appends the component to the target and returns its element', () => {
    const target = document.createElement('div');
    document.body.append(target);
    target.append(document.createElement('span'));

    const { element } = _createComponent(owner, Card, { target });

    expect(element).toBeInstanceOf(Card);
    expect(target.lastChild).toBe(element);
    expect(element.isConnected).toBe(true);
  });

  it('creates a customized built-in element with the tag it extends and its selector as is', async () => {
    const { customElementOf } = await import('../custom-element-of/custom-element-of.util');
    class Copy extends customElementOf(HTMLButtonElement) {
      public readonly text = input<string>('');
    }
    Object.defineProperty(Copy, Symbol.for('Symbol.metadata'), { value: { selector: 'x-created-copy', extends: 'button' } });
    customElements.define('x-created-copy', Copy, { extends: 'button' });

    const { element } = _createComponent(owner, Copy, { target: document.body, properties: [{ text: () => 'Copy' }] });

    expect(element).toBeInstanceOf(Copy);
    expect(element.localName).toBe('button');
    expect(element.getAttribute('is')).toBe('x-created-copy');
    expect(element.text()).toBe('Copy');
  });

  it('creates the component in a scope under the name the scope gives it', () => {
    const registry = { getName: (klass: unknown) => klass === Card ? 'acme-card' : null, get: () => undefined } as unknown as CustomElementRegistry;
    const scope = { name: 'legacy', registry, directives: undefined };
    const createElement = vi.spyOn(document, 'createElement');

    _createComponent(owner, Card, { target: document.createElement('div'), scope });

    expect(createElement).toHaveBeenCalledWith('acme-card', { customElementRegistry: registry });
    expect(() => _createComponent(owner, Tipped, { target: document.createElement('div'), scope })).toThrow('Tipped is not an element of scope "legacy": add it to the elements of createScope(\'legacy\', …)');
    createElement.mockRestore();
  });

  it('throws for a component whose selector another class holds globally, which only a scope creates', () => {
    class Shadowed extends CustomElement { }
    Object.defineProperty(Shadowed, Symbol.for('Symbol.metadata'), { value: { selector: customElements.getName(Card) } });
    const target = document.createElement('div');

    expect(() => _createComponent(owner, Shadowed, { target })).toThrow(`<${customElements.getName(Card)}> is an element of Card, which defined it first: create Shadowed through a scope holding it, createComponent(Shadowed, { scope, … })`);
    expect(target.childNodes).toHaveLength(0);
  });

  it('sets the inputs before the component is initialized', () => {
    const { element } = _createComponent(owner, Card, { target: document.body, properties: [{ heading: () => 'Hello', size: () => '21' }] });

    expect(element.headingOnInit).toEqual(['Hello']);
    // The value goes through the transform of the input
    expect(element.size()).toBe(21);
  });

  it('updates an input when a signal read by its getter changes', async () => {
    const heading = signal('first');
    const { element } = _createComponent(owner, Card, { target: document.body, properties: [{ heading: () => heading() }] });

    heading.set('second');
    await flush();

    expect(element.heading()).toBe('second');
  });

  it('binds a group of inputs only while its condition holds, resetting them to their default value', async () => {
    const enabled = signal(false);
    const { element } = _createComponent(owner, Card, { target: document.body, properties: [{ heading: () => 'fixed' }, { condition: () => enabled(), count: () => 5, mode: () => 'compact' }] });
    expect([element.count(), element.mode()]).toEqual([0, 'wide']);

    enabled.set(true);
    await flush();
    expect([element.count(), element.mode()]).toEqual([5, 'compact']);

    enabled.set(false);
    await flush();
    expect([element.heading(), element.count(), element.mode()]).toEqual(['fixed', 0, 'wide']);
  });

  it('throws for an input bound as condition or an event named condition, which it reads as the condition of their group', () => {
    const Toggle = define(class Toggle extends CustomElement {
      public readonly condition = input<boolean>(true);
      public readonly label = input<string>('default');
    });
    Object.assign((Toggle as unknown as Record<symbol, object>)[Symbol.for('Symbol.metadata')], { aliasToAttribute: { condition: 'condition', label: 'label' }, events: new Set(['condition']) });

    expect(() => _createComponent(owner, Toggle, { target: document.body, properties: [{ condition: () => false, label: () => 'given' }] }))
      .toThrow('Toggle declares an input bound as "condition", which createComponent reads as the condition of its group: give the input an alias to bind it');
    expect(() => _createComponent(owner, Toggle, { target: document.body, events: [{ condition: () => true }] } as never))
      .toThrow('Toggle declares an event named "condition", which createComponent reads as the condition of its group: listen to it with addEventListener');
    expect(() => _createComponent(owner, Card, { target: document.body, properties: [{ condition: () => true, count: () => 1 }], events: [{ condition: () => true, closed: () => undefined }] })).not.toThrow();
  });

  it('throws when an input is bound by more than one group', () => {
    expect(() => _createComponent(owner, Card, { target: document.body, properties: [{ count: () => 1 }, { condition: () => true, count: () => 2 }] }))
      .toThrow('Property "count" is bound by more than one group');
  });

  it('binds the inputs declaring an alias by it, setting them by the name of their property', async () => {
    const value = signal('first');
    const { element } = _createComponent(owner, Crossed, {
      target: document.body,
      properties: [{ value: () => value(), initialValue: () => '7' }],
      directives: [{ directive: Hint, properties: [{ hint: () => 'tip' }] }]
    });

    expect(element.internalValue()).toBe('first');
    expect(element.value()).toBe(7);
    expect(Hint.last!.text()).toBe('tip');

    value.set('second');
    await flush();

    expect(element.internalValue()).toBe('second');
    expect(element.value()).toBe(7);
  });

  it('sets once the inputs it is given, as the server does, an exposed one into its directive, a group whose condition fails left out', () => {
    const element = new Tipped();
    _setCreatedInputs(element, Tipped, [{ condition: () => false, tip: () => 'never' }]);
    expect((element.hostDirectives.get(Hint) as Hint).text()).toBe('');

    _setCreatedInputs(element, Tipped, [{ condition: () => true, tip: () => 'given' }]);
    expect((element.hostDirectives.get(Hint) as Hint).text()).toBe('given');
    expect(() => _setCreatedInputs(element, Tipped, [{ nope: () => 1 } as never])).toThrow('nope');
  });

  it('binds an input a host directive exposes by the name it is exposed with, setting it into the directive', async () => {
    const enabled = signal(true);
    const tip = signal('first');
    const { element } = _createComponent(owner, Tipped, { target: document.body, properties: [{ condition: () => enabled(), tip: () => tip() }] });
    const hint = element.hostDirectives.get(Hint) as Hint;

    expect(hint.text()).toBe('first');

    tip.set('second');
    await flush();
    expect(hint.text()).toBe('second');

    enabled.set(false);
    await flush();
    expect(hint.text()).toBe('');
  });

  it('throws when a name is neither an input of the component nor one its host directives expose, as a template does', () => {
    const target = document.createElement('div');

    expect(() => _createComponent(owner, Card, { target, properties: [{ hedaing: () => 'x' }] })).toThrow('Card does not declare a property named "hedaing"');
    expect(() => _createComponent(owner, Card, { target, properties: [{ double: () => 1 }] })).toThrow('Card does not declare a property named "double"');
    expect(() => _createComponent(owner, Tipped, { target, properties: [{ hint: () => 'x' }] })).toThrow('Tipped does not declare a property named "hint"');
    expect(target.childNodes).toHaveLength(0);
  });

  it('throws when an input declaring an alias is bound by the name of its property', () => {
    expect(() => _createComponent(owner, Crossed, { target: document.body, properties: [{ internalValue: () => 'x' } as never] }))
      .toThrow('"internalValue" is the property of an input of Crossed declaring an alias: bind it by its alias');
  });

  it('requires the required inputs of the component and of its directives to be bound by a group without condition', () => {
    const missing = 'is not bound by a group without condition of createComponent';
    const target = document.createElement('div');

    expect(() => _createComponent(owner, Profile, { target })).toThrow(`The required input "name" of Profile ${missing}`);
    expect(() => _createComponent(owner, Profile, { target, properties: [{ condition: () => true, name: () => 'Ada' }] })).toThrow(`The required input "name" of Profile ${missing}`);
    expect(() => _createComponent(owner, Card, { target, directives: [Label] })).toThrow(`The required input "text" of Label ${missing}`);
    expect(() => _createComponent(owner, Card, { target, directives: [{ directive: Label, properties: [{ condition: () => true, text: () => 'x' }] }] })).toThrow(`The required input "text" of Label ${missing}`);
    expect(target.childNodes).toHaveLength(0);

    const { element } = _createComponent(owner, Profile, { target, properties: [{ name: () => 'Ada' }], directives: [{ directive: Label, condition: () => true, properties: [{ text: () => 'x' }] }] });

    expect(element.name()).toBe('Ada');
  });

  it('listens to the events of the component and to the native ones', () => {
    const onChanged = vi.fn();
    const onClick = vi.fn();
    const { element } = _createComponent(owner, Card, { target: document.body, events: [{ changed: event => onChanged(event.detail), click: onClick }] });

    element.changed.dispatch(3);
    element.click();

    expect(onChanged).toHaveBeenCalledWith(3);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('binds a model as an input and listens to its event of change', () => {
    const onValueChange = vi.fn();
    const value = signal(3);
    const { element } = _createComponent(owner, Picker, { target: document.body, properties: [{ value: () => value() }], events: [{ valueChange: event => onValueChange(event.detail) }] });

    expect(element.value()).toBe(3);
    element.value.set(4);

    expect(onValueChange).toHaveBeenCalledWith(4);
  });

  it('calls a listener with the event alone, the element being this, as addEventListener does', () => {
    const targets = new Array<EventTarget | null>();
    const onClick = vi.fn((event: MouseEvent) => targets.push(event.currentTarget));
    const { element } = _createComponent(owner, Card, { target: document.body, events: [{ click: onClick }] });

    element.click();

    expect(onClick.mock.calls[0]).toHaveLength(1);
    expect(onClick.mock.calls[0][0]).toBeInstanceOf(MouseEvent);
    expect(targets).toEqual([element]);
    expect(onClick.mock.contexts[0]).toBe(element);
  });

  it('listens to a group of events only while its condition holds', async () => {
    const enabled = signal(true);
    const onClosed = vi.fn();
    const { element } = _createComponent(owner, Card, { target: document.body, events: [{ condition: () => enabled(), closed: onClosed }] });

    element.closed.dispatch();
    enabled.set(false);
    await flush();
    element.closed.dispatch();

    expect(onClosed).toHaveBeenCalledOnce();
  });

  it('throws when the class is not decorated with @WebComponent', () => {
    const Undecorated = class Undecorated extends CustomElement { };

    expect(() => _createComponent(owner, Undecorated, { target: document.body })).toThrow('Undecorated does not seem to be decorated with @WebComponent');
  });

  it('is not tracked by an effect it is created in', async () => {
    const heading = signal('first');
    const runs = vi.fn();
    const dispose = effect(() => {
      runs();
      _createComponent(owner, Card, { target: document.body, properties: [{ heading: () => heading() }] });
    });

    heading.set('second');
    await flush();
    dispose();

    expect(runs).toHaveBeenCalledOnce();
  });

  describe('directives', () => {
    it('applies a directive given by its class, once the component is mounted', () => {
      const { element } = _createComponent(owner, Card, { target: document.body, directives: [Tooltip] });

      expect(lastTooltip().element).toBe(element);
      expect(lastTooltip().mounted).toBe(true);
    });

    it('binds the inputs and listens to the events of a directive, also conditionally', async () => {
      const enabled = signal(false);
      const onToggled = vi.fn();
      const onConditionalToggled = vi.fn();
      _createComponent(owner, Card, {
        target: document.body,
        directives: [{
          directive: Tooltip,
          properties: [{ condition: () => enabled(), text: () => 'Hint' }],
          events: [{ toggled: event => onToggled(event.detail) }, { condition: () => enabled(), toggled: onConditionalToggled }]
        }]
      });
      const tooltip = lastTooltip();
      expect(tooltip.text()).toBe('');

      enabled.set(true);
      await flush();
      tooltip.toggled.dispatch(true);

      expect(tooltip.text()).toBe('Hint');
      expect(onToggled).toHaveBeenCalledWith(true);
      expect(onConditionalToggled).toHaveBeenCalledOnce();
    });

    it('applies a directive only while its condition holds, a new instance each time it holds again', async () => {
      const enabled = signal(true);
      _createComponent(owner, Card, { target: document.body, directives: [{ directive: Tooltip, condition: () => enabled(), properties: [{ text: () => 'Hint' }] }] });
      const first = lastTooltip();
      expect([first.mounted, first.text()]).toEqual([true, 'Hint']);

      enabled.set(false);
      await flush();
      expect(first.destroyed).toHaveBeenCalledOnce();

      enabled.set(true);
      await flush();
      expect(lastTooltip()).not.toBe(first);
      expect(lastTooltip().text()).toBe('Hint');
    });

    it('throws when a directive is not a custom directive', () => {
      expect(() => _createComponent(owner, Card, { target: document.body, directives: [Visible as never] })).toThrow('Directive Visible is not a CustomDirective');
    });
  });

  describe('destroy', () => {
    it('is not tracked by an effect it is called in', async () => {
      const user = signal('ada');
      const { element, destroy } = _createComponent(owner, Card, { target: document.body });
      element.destroyed.mockImplementation(() => user());
      const runs = vi.fn();
      const dispose = effect(() => {
        runs();
        destroy();
      });

      user.set('grace');
      await flush();
      dispose();

      expect(element.destroyed).toHaveBeenCalledOnce();
      expect(runs).toHaveBeenCalledOnce();
    });

    it('removes the element, destroying the component and its directives and unbinding its inputs', async () => {
      const target = document.createElement('div');
      document.body.append(target);
      const heading = signal('first');
      const { element, destroy } = _createComponent(owner, Card, { target, properties: [{ heading: () => heading() }], directives: [Tooltip] });

      destroy();
      heading.set('second');
      await flush();

      expect(target.childNodes).toHaveLength(0);
      expect(element.destroyed).toHaveBeenCalledOnce();
      expect(lastTooltip().destroyed).toHaveBeenCalledOnce();
      expect(element.heading()).toBe('first');
    });

    it('destroys a component taken out of the document with the DOM APIs, and the ones inside it', () => {
      const { element, destroy } = _createComponent(owner, Card, { target: document.body });
      const { element: light } = _createComponent(null, Card, { target: element });
      const plain = document.createElement('div');
      plain.attachShadow({ mode: 'open' });
      element.append(plain);
      const { element: deep } = _createComponent(null, Card, { target: plain });
      plain.shadowRoot!.append(deep);
      element.remove();
      expect(element.destroyed).not.toHaveBeenCalled();

      destroy();
      destroy();

      expect([element, light, deep].map(card => card.destroyed.mock.calls.length)).toEqual([1, 1, 1]);
    });

    it('removes the context of the component from the context its owner has when destroyed', () => {
      const staging = _scope(null, EMPTY_LAYOUT);
      const connected = _scope(null, EMPTY_LAYOUT);
      let current = staging;
      const { destroy } = _createComponent(() => current, Card, { target: document.body });
      expect(childrenOf(staging)).toHaveLength(1);

      moveTo(staging, connected);
      current = connected;
      destroy();

      expect(childrenOf(connected)).toHaveLength(0);
    });

    it('removes the element also from where other code moved it, or inserted it again after the framework destroyed it', () => {
      const target = document.body.appendChild(document.createElement('div'));
      const other = document.body.appendChild(document.createElement('div'));
      const moved = _createComponent(owner, Card, { target });
      other.append(moved.element);
      moved.destroy();
      expect(other.childNodes).toHaveLength(0);
      expect(moved.element.destroyed).toHaveBeenCalledOnce();

      const removed = _createComponent(owner, Card, { target });
      _removeNode(document.body, target);
      other.append(removed.element);
      removed.destroy();
      expect(other.childNodes).toHaveLength(0);
      expect(removed.element.destroyed).toHaveBeenCalledTimes(2);
    });

    it('does nothing when called again, or after its owner is cleared', () => {
      const context = _scope(null, EMPTY_LAYOUT);
      const { element, destroy } = _createComponent(() => context, Card, { target: document.body });

      clear(context);
      destroy();
      destroy();

      expect(element.isConnected).toBe(false);
      expect(element.destroyed).toHaveBeenCalledOnce();
    });
  });

  describe('destroyed by the framework with the nodes around it', () => {
    it.each(['with an owner', 'without owner'])('releases what is bound to the component created %s', async kind => {
      const context = _scope(null, EMPTY_LAYOUT);
      // The element of a block of a template, which then removes it
      const target = document.body.appendChild(document.createElement('div'));
      const heading = signal('first');
      const read = vi.fn(() => heading());
      const { element, destroy } = _createComponent(kind === 'with an owner' ? () => context : null, Card, { target, properties: [{ heading: read }], directives: [Tooltip] });
      expect(childrenOf(context)).toHaveLength(kind === 'with an owner' ? 1 : 0);

      _removeNode(document.body, target);
      read.mockClear();
      heading.set('second');
      await flush();

      expect(element.destroyed).toHaveBeenCalledOnce();
      expect(lastTooltip().destroyed).toHaveBeenCalledOnce();
      expect(read).not.toHaveBeenCalled();
      expect(childrenOf(context)).toHaveLength(0);
      expect(element.parentNode).toBe(target);

      destroy();
      clear(context);
      expect(element.destroyed).toHaveBeenCalledOnce();
    });

    it.each(['the element around it', 'its owner'])('releases what is bound to the component whose first render destroys %s', async kind => {
      const parent = _createComponent(null, Card, { target: document.body });
      const target = document.body.appendChild(document.createElement('div'));
      const Closing = define(class Closing extends CustomElement {
        public readonly heading = input<string>('');

        public onInit(): void {
          kind === 'its owner' ? parent.destroy() : _removeNode(document.body, target);
        }
      });
      const heading = signal('first');
      const read = vi.fn(() => heading());
      const { element, destroy } = createComponent(Closing, { owner: parent.element, target, properties: [{ heading: read }], directives: [Tooltip] });
      read.mockClear();
      heading.set('second');
      await flush();

      expect(element).toBeInstanceOf(Closing);
      expect(element.isConnected).toBe(false);
      expect(read).not.toHaveBeenCalled();
      expect(lastTooltip().destroyed).toHaveBeenCalledOnce();
      expect(() => destroy()).not.toThrow();
      parent.destroy();
    });
  });

  describe('owner', () => {
    it('destroys the component when the context of its owner is cleared', async () => {
      const context = _scope(null, EMPTY_LAYOUT);
      const heading = signal('first');
      const { element } = _createComponent(() => context, Card, { target: document.body, properties: [{ heading: () => heading() }], directives: [Tooltip] });

      clear(context);
      heading.set('second');
      await flush();

      expect(element.isConnected).toBe(false);
      expect(element.destroyed).toHaveBeenCalledOnce();
      expect(lastTooltip().destroyed).toHaveBeenCalledOnce();
      expect(element.heading()).toBe('first');
    });

    it('keeps out of a @try a component created while its content renders without owner, or for an owner outside of it, as a toast a service shows', () => {
      const parentContext = _scope(null, STRUCTURAL_LAYOUT);
      const parentNode = document.body.appendChild(document.createElement('div'));
      const outside = _scope(null, EMPTY_LAYOUT);
      const created: Array<InstanceType<typeof Card>> = [];

      _try(parentNode, parentContext, null, {
        container: 0,
        content: (_parentNode, context) => {
          const scope = _scope(context, EMPTY_LAYOUT);
          created.push(_createComponent(null, Card, { target: document.body }).element);
          created.push(_createComponent(() => scope, Card, { target: document.body }).element);
          created.push(_createComponent(() => outside, Card, { target: document.body }).element);
          throw new Error('boom');
        },
        catch: (_parentNode, context) => _scope(context, EMPTY_LAYOUT)
      });

      const [toast, owned, shown] = created;
      expect(toast.isConnected).toBe(true);
      expect(toast.destroyed).not.toHaveBeenCalled();
      expect(owned.isConnected).toBe(false);
      expect(owned.destroyed).toHaveBeenCalledOnce();
      expect(shown.isConnected).toBe(true);
      clear(outside);
      expect(shown.isConnected).toBe(false);
      expect(shown.destroyed).toHaveBeenCalledOnce();
    });
  });

  describe('the services of the owner', () => {
    const OWNER = Symbol.for('xaendar.owner');
    const lookedUpFrom = (element: Element) => (element as unknown as Record<symbol, unknown>)[OWNER];

    it('are found from a component created elsewhere in the page, as a toast in the body, as soon as it is connected', () => {
      let onConnection: unknown;
      const Toast = define(class Toast extends CustomElement {
        public onInit(): void {
          onConnection = lookedUpFrom(this);
        }
      });
      const parent = _createComponent(null, Card, { target: document.body }).element;

      const { element } = createComponent(Toast, { owner: parent, target: document.body });
      expect(lookedUpFrom(element)).toBe(parent);
      expect(onConnection).toBe(parent);
    });

    it('are found from the element of the directive creating it', () => {
      _createComponent(null, Card, { target: document.body, directives: [Tooltip] });
      const { element } = createComponent(Card, { owner: lastTooltip(), target: document.body });
      expect(lookedUpFrom(element)).toBe(lastTooltip().element);
    });

    it('are left to the tree from what the owner shows elsewhere, as the content of a portal, whose own services come first', () => {
      const parent = _createComponent(null, Card, { target: document.body }).element;
      const holder = document.body.appendChild(document.createElement('div'));
      Object.assign(holder, { [OWNER]: parent });
      const shown = holder.appendChild(document.createElement('p'));
      expect(lookedUpFrom(createComponent(Card, { owner: parent, target: shown }).element)).toBeUndefined();
    });

    it('are left to the tree below the owner, its shadow roots included, out of the document and without owner', () => {
      const parent = _createComponent(null, Card, { target: document.body }).element;
      const inside = parent.appendChild(document.createElement('div')).attachShadow({ mode: 'open' }).appendChild(document.createElement('p'));

      expect(lookedUpFrom(createComponent(Card, { owner: parent }).element)).toBeUndefined();
      expect(lookedUpFrom(createComponent(Card, { owner: parent, target: inside }).element)).toBeUndefined();
      expect(lookedUpFrom(createComponent(Card, { owner: parent, target: document.createElement('div') }).element)).toBeUndefined();
      const form = document.createElement('form');
      Object.defineProperty(form, 'isConnected', { configurable: true, value: document.createElement('input') });
      expect(lookedUpFrom(createComponent(Card, { owner: parent, target: form }).element)).toBeUndefined();
      expect(lookedUpFrom(createComponent(Card, { target: document.body }).element)).toBeUndefined();
    });
  });

  describe('an owner removed with the DOM APIs', () => {
    /**
     * Mounts an owner and a component it creates into the target, whose heading follows a signal.
     */
    function mount(target: Element, directives: Constructor<InstanceType<typeof CustomDirective>>[] = []) {
      const heading = signal('first');
      const parent = _createComponent(null, Card, { target: document.body });
      const create = () => createComponent(Card, { owner: parent.element, target, properties: [{ heading: () => heading() }], directives });
      return { heading, parent, create };
    }

    it('takes the component created outside it out of the document, and puts it back at the end of its target once it resumes', async () => {
      const target = document.body.appendChild(document.createElement('div'));
      const { heading, parent, create } = mount(target);
      const { element } = create();

      parent.element.remove();
      expect(element.isConnected).toBe(false);
      expect(target.childNodes).toHaveLength(0);
      heading.set('second');
      await flush();
      expect(element.heading()).toBe('first');

      target.append('other');
      document.body.append(parent.element);
      expect(target.lastChild).toBe(element);
      expect(element.heading()).toBe('second');
      expect(element.headingOnInit).toEqual(['first']);
      expect(element.destroyed).not.toHaveBeenCalled();

      parent.destroy();
      expect(element.isConnected).toBe(false);
      expect(element.destroyed).toHaveBeenCalledOnce();
    });

    it('puts it back into a form whatever the names of its fields', () => {
      const form = document.body.appendChild(document.createElement('form'));
      const { parent, create } = mount(form);
      for (const name of ['append', 'insertBefore']) {
        Object.defineProperty(form, name, { configurable: true, value: document.createElement('input') });
      }
      const { element } = create();

      parent.element.remove();
      expect(element.isConnected).toBe(false);
      document.body.append(parent.element);
      expect(element.parentNode).toBe(form);
      parent.destroy();
      expect(form.childNodes).toHaveLength(0);
    });

    it('takes out, puts back and destroys a component that is a form whatever the names of its fields', async () => {
      const { customElementOf } = await import('../custom-element-of/custom-element-of.util');
      class Form extends customElementOf(HTMLFormElement) { }
      Object.defineProperty(Form, Symbol.for('Symbol.metadata'), { value: { selector: 'x-created-form', extends: 'form' } });
      customElements.define('x-created-form', Form, { extends: 'form' });
      const target = document.body.appendChild(document.createElement('div'));
      const { parent } = mount(target);
      const { element } = createComponent(Form, { owner: parent.element, target });
      for (const name of ['isConnected', 'parentNode', 'remove', 'constructor']) {
        Object.defineProperty(element, name, { configurable: true, value: document.createElement('input') });
      }

      parent.element.remove();
      expect(target.childNodes).toHaveLength(0);
      document.body.append(parent.element);
      expect(target.firstChild).toBe(element);
      parent.destroy();
      expect(target.childNodes).toHaveLength(0);
    });

    it('takes out also what a directive applied to the component created outside', () => {
      const created = new Array<Element>();
      class Pointer extends CustomDirective {
        public onInit(): void {
          created.push(createComponent(Card, { owner: this, target: document.body }).element);
        }
      }
      const { parent, create } = mount(document.body, [Pointer]);
      const { element } = create();

      parent.element.remove();
      expect([element, ...created].map(({ isConnected }) => isConnected)).toEqual([false, false]);
      document.body.append(parent.element);
      expect([element, ...created].map(({ isConnected }) => isConnected)).toEqual([true, true]);
      parent.destroy();
    });

    it('leaves where they are the component inside the owner, one other code took out, and one it inserted elsewhere meanwhile', () => {
      const { parent, create } = mount(document.body);
      const inside = createComponent(Card, { owner: parent.element }).element;
      const out = create().element;
      const elsewhere = create().element;
      const other = document.createElement('div');
      out.remove();

      parent.element.remove();
      other.append(elsewhere);
      document.body.append(parent.element);

      expect(inside.parentNode).toBe(parent.element);
      expect(out.parentNode).toBeNull();
      expect(elsewhere.parentNode).toBe(other);
      parent.destroy();
    });

    it('destroys the component taken out of the document, by its reference or with the owner', () => {
      const { parent, create } = mount(document.body);
      const first = create();
      const second = create();
      parent.element.remove();

      first.destroy();
      expect(first.element.destroyed).toHaveBeenCalledOnce();
      parent.destroy();
      expect(second.element.destroyed).toHaveBeenCalledOnce();
      expect([first.element.isConnected, second.element.isConnected]).toEqual([false, false]);
    });

    it('does not put back a component a binding destroys as the owner resumes', () => {
      const { heading, parent } = mount(document.body);
      const { element, destroy } = createComponent(Card, {
        owner: parent.element,
        target: document.body,
        properties: [{
          heading: () => {
            if (heading() === 'second') {
              destroy();
            }
            return heading();
          }
        }]
      });
      parent.element.remove();
      heading.set('second');

      document.body.append(parent.element);

      expect(element.isConnected).toBe(false);
      expect(element.destroyed).toHaveBeenCalledOnce();
      parent.destroy();
    });

    it('leaves the component where it is when the owner is back in the document already, moved by one call', () => {
      const context = _scope(null, EMPTY_LAYOUT);
      const host = document.body.appendChild(document.createElement('div')) as unknown as InstanceType<typeof CustomElement>;
      const { element } = _createComponent(() => context, Card, { target: document.body }, { element: host, [IS_SUSPENDED]: () => false } as unknown as InstanceType<typeof CustomDirective>);

      suspendScope(context);
      expect(element.isConnected).toBe(true);
      resumeScope(context);
      expect(element.isConnected).toBe(true);
      clear(context);
    });

    it('waits for the owner to resume when it is created while the owner is suspended', async () => {
      const { heading, parent, create } = mount(document.body);
      parent.element.remove();

      const { element } = create();
      expect(element.isConnected).toBe(false);
      heading.set('second');
      await flush();
      expect(element.heading()).toBe('first');

      document.body.append(parent.element);
      expect(element.isConnected).toBe(true);
      expect(element.heading()).toBe('second');
      parent.destroy();
    });
  });

  describe('content', () => {
    it('appends the nodes to the element once its directives are applied', () => {
      const text = document.createTextNode('text');
      const span = document.createElement('span');
      const { element } = _createComponent(owner, Card, { target: document.body, directives: [Tooltip], content: [text, span] });

      expect([...element.childNodes]).toEqual([text, span]);
      expect(lastTooltip().children).toBe(0);
    });

    it('appends the nodes of a fragment', () => {
      const fragment = document.createDocumentFragment();
      const first = document.createElement('b');
      const second = document.createElement('i');
      fragment.append(first, second);

      const { element } = _createComponent(owner, Card, { target: document.body, content: [fragment] });

      expect([...element.childNodes]).toEqual([first, second]);
    });

    it('keeps the nodes in the element when the component is destroyed', () => {
      const span = document.createElement('span');
      const { element, destroy } = _createComponent(owner, Card, { target: document.body, content: [span] });

      destroy();

      expect(span.parentNode).toBe(element);
    });
  });

  it('keeps none of its options in its reference: a node of the content taken out of the component is collected', async () => {
    setFlagsFromString('--expose-gc');
    const collect: () => void = runInNewContext('gc');
    const content = new Array<WeakRef<Element>>();
    const reference = (() => {
      const span = document.createElement('span');
      content.push(new WeakRef(span));
      const created = _createComponent(null, Card, { target: document.body, content: [span] });
      span.remove();
      return created;
    })();
    await new Promise(resolve => setTimeout(resolve, 5));
    collect();
    expect(content[0].deref()).toBeUndefined();
    reference.destroy();
  });

  it('types the bindings after the inputs and the events of the component and of each directive', () => {
    const check = () => {
      const host = null as unknown as InstanceType<typeof CustomElement>;
      // A native event gets the type its map declares, a literal value is kept for an input typed as a union of literals
      createComponent(Card, { owner: host, target: document.body, properties: [{ mode: () => 'compact' }], events: [{ click: event => event.clientX }] });
      // @ts-expect-error the value of an input has its type
      createComponent(Card, { owner: host, target: document.body, properties: [{ count: () => 'one' }] });
      // The value of an input with a transform is the one its transform takes
      createComponent(Card, { owner: host, target: document.body, properties: [{ size: () => '21' }] });
      // @ts-expect-error the transform of the input takes a string, not the type of its value
      createComponent(Card, { owner: host, target: document.body, properties: [{ size: () => 21 }] });
      // An input declaring an alias is bound by it, with the type its transform takes
      createComponent(Crossed, { owner: host, target: document.body, properties: [{ value: () => 'x', initialValue: () => '1' }], directives: [{ directive: Hint, properties: [{ hint: () => 'tip' }] }] });
      // @ts-expect-error the input named like the alias of another one takes the type of its transform
      createComponent(Crossed, { owner: host, target: document.body, properties: [{ initialValue: () => 1 }] });
      // @ts-expect-error the input of a directive declaring an alias is not bound by the name of its property
      createComponent(Card, { owner: host, target: document.body, directives: [{ directive: Hint, properties: [{ text: () => 'tip' }] }] });
      // @ts-expect-error the detail of an event is the value of its output
      createComponent(Card, { owner: host, target: document.body, events: [{ changed: event => event.detail.toUpperCase() }] });
      // @ts-expect-error the value of a directive input has its type
      createComponent(Card, { owner: host, target: document.body, directives: [{ directive: Tooltip, properties: [{ text: () => 1 }] }] });
      // @ts-expect-error the detail of a directive event is the value of its output
      createComponent(Card, { owner: host, target: document.body, directives: [{ directive: Tooltip, events: [{ toggled: event => event.detail.toUpperCase() }] }] });
      // A model is bound as an input, by its alias when it declares one, and its event of change is named after it, its detail being its value
      createComponent(Picker, { owner: host, target: document.body, properties: [{ value: () => 1, on: () => true }], events: [{ valueChange: event => event.detail.toFixed(), onChange: event => !event.detail }] });
      // @ts-expect-error the value of a model has its type
      createComponent(Picker, { owner: host, target: document.body, properties: [{ value: () => 'one' }] });
      // @ts-expect-error the detail of the event of change of a model is its value
      createComponent(Picker, { owner: host, target: document.body, events: [{ valueChange: event => event.detail.toUpperCase() }] });
      /*
        A name the component does not declare may be one a host directive exposes, which TypeScript cannot see: it is
        accepted, with a getter of any value or a listener taking an event
      */
      createComponent(Card, { owner: host, target: document.body, properties: [{ double: () => 1, tip: () => true }], events: [{ heading: () => 'x', tipShown: (event: CustomEvent<string>) => event.detail.toUpperCase() }] });
      createComponent(Picker, { owner: host, target: document.body, events: [{ checkedChange: event => event.type, value: () => undefined }] });
      // @ts-expect-error the inputs of a directive are the ones it declares, since a directive exposes nothing
      createComponent(Card, { owner: host, target: document.body, directives: [{ directive: Tooltip, properties: [{ tip: () => 1 }] }] });
      // @ts-expect-error the events of a directive are the ones it declares
      createComponent(Card, { owner: host, target: document.body, directives: [{ directive: Tooltip, events: [{ tipShown: () => undefined }] }] });
      // A member typed any is neither an input nor an event, and leaves the others typed
      createComponent(Loose, { owner: host, target: document.body, properties: [{ label: () => 'x' }], events: [{ picked: event => event.detail.toFixed() }] });
      // @ts-expect-error the value of an input keeps its type next to a member typed any
      createComponent(Loose, { owner: host, target: document.body, properties: [{ label: () => 1 }] });
      // @ts-expect-error the detail of an event keeps its type next to a member typed any
      createComponent(Loose, { owner: host, target: document.body, events: [{ picked: event => event.detail.toUpperCase() }] });
    };

    expect(check).toBeTypeOf('function');
  });
});
