// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { INITIALIZE, INTERNAL_APPLY_ATTRIBUTE_INPUTS, INTERNAL_ATTRIBUTE_INPUTS } from '../../costants';
import type { InputSignal } from '../../signals/types/input-signal.type';
import type { BindingHost } from '../../types/binding-host.type';
import type { WebComponentMetadata } from '../../types/web-component/web-component-metadata.type';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { Attribute } = await import('./attribute.decorator');
const { Reflected } = await import('../reflected/reflected.decorator');
const { Property } = await import('../property/property.decorator');
const { Model } = await import('../model/model.decorator');
const { _applyAttributeInputs } = await import('../../utils/attribute-inputs/attribute-inputs.util');

/**
 * Applies decorators to the accessor of the given name, in the order the decorators of a class apply them, the one
 * written last first: `decorators` lists them in that order.
 */
function decorate(decorators: unknown[], name = 'label', metadata = {} as WebComponentMetadata): { metadata: WebComponentMetadata, initializers: Array<(this: object) => void> } {
  const initializers = new Array<(this: object) => void>();
  const context = { kind: 'accessor', name, static: false, metadata, access: { get: () => undefined }, addInitializer: (initializer: (this: object) => void) => initializers.push(initializer) };
  let target: unknown = { get: () => undefined, set: () => undefined };
  for (const decorator of decorators) {
    target = (decorator as (target: unknown, context: unknown) => unknown)(target, context) ?? target;
  }

  return { metadata, initializers };
}

describe('Attribute decorator', () => {
  it('registers the input under the attribute named after it, its alias, or the string given in lowercase', () => {
    const deduced = decorate([Property(false), Attribute()], 'showValue').metadata;
    const aliased = decorate([Property<InputSignal<number>, number, number, never>(0, { alias: 'userSize' as never }), Attribute()], 'size').metadata;
    const named = decorate([Property(''), Attribute('userId')]).metadata;

    expect(deduced[INTERNAL_ATTRIBUTE_INPUTS]).toEqual({ 'show-value': { property: 'showValue', convert: expect.any(Function), reflects: false } });
    expect(aliased[INTERNAL_ATTRIBUTE_INPUTS]).toEqual({ 'user-size': { property: 'size', convert: expect.any(Function), reflects: false } });
    expect(named[INTERNAL_ATTRIBUTE_INPUTS]).toEqual({ userid: { property: 'label', convert: expect.any(Function), reflects: false } });
    expect(deduced[INTERNAL_APPLY_ATTRIBUTE_INPUTS]).toBe(_applyAttributeInputs);
  });

  it('deduces the conversion from the type of the default value', () => {
    const { metadata } = decorate([Property(0), Attribute()], 'size');

    expect(metadata[INTERNAL_ATTRIBUTE_INPUTS]!.size!.convert('7')).toBe(7);
  });

  it('marks the input reflected on the same attribute, whichever of @Reflected and @Attribute is applied first', () => {
    const after = decorate([Property(false), Reflected(), Attribute()], 'open').metadata;
    const before = decorate([Property(false), Attribute(), Reflected()], 'open').metadata;
    const other = decorate([Property(false), Attribute(), Reflected('aria-pressed')], 'open').metadata;

    expect(after[INTERNAL_ATTRIBUTE_INPUTS]!.open!.reflects).toBe(true);
    expect(before[INTERNAL_ATTRIBUTE_INPUTS]!.open!.reflects).toBe(true);
    expect(other[INTERNAL_ATTRIBUTE_INPUTS]!.open!.reflects).toBe(false);
  });

  it('takes the conversion of a required input or of an input with a transform from the function given', () => {
    const convert = (value: string) => value.length;
    const required = decorate([Property.required(), Attribute(convert)], 'level').metadata;
    const transformed = decorate([Property<InputSignal<number, string>>(0, { transform: (value: string) => Number(value) }), Attribute((value: string) => value)]).metadata;

    expect(required[INTERNAL_ATTRIBUTE_INPUTS]!.level!.convert).toBe(convert);
    expect(transformed[INTERNAL_ATTRIBUTE_INPUTS]!.label!.convert('7')).toBe('7');
    expect(() => decorate([Property.required(), Attribute()], 'level')).toThrow('@Attribute on level is written by the attribute "level", whose text cannot be converted');
    expect(() => decorate([Property<InputSignal<number, string>>(0, { transform: (value: string) => Number(value) }), Attribute()])).toThrow('@Attribute on label is written by the attribute "label" and declares a transform');
  });

  it('lets an attribute write a model', () => {
    const { metadata } = decorate([Model(0), Attribute()], 'count');

    expect(metadata[INTERNAL_ATTRIBUTE_INPUTS]!.count!.convert('3')).toBe(3);
  });

  it('rejects the classes, the style and the parts', () => {
    expect(() => decorate([Property(''), Attribute('class')])).toThrow('@Attribute on label is written by the attribute "class": the classes, the style and the parts are not the attribute of an input');
  });

  it('rejects an accessor without @Property or @Model written below it', () => {
    decorate([Property(0)], 'size');

    expect(() => decorate([Attribute()], 'size')).toThrow('@Attribute on size decorates no input: write it above the @Property or @Model of the accessor');
    const metadata = {} as WebComponentMetadata;
    decorate([Property(0)], 'size', metadata);
    expect(() => decorate([Attribute()], 'other', metadata)).toThrow('@Attribute on other decorates no input');
  });

  it('keeps the value assigned to the property before the upgrade, which the input takes after it, leaving the input as it is', () => {
    const metadata = {} as WebComponentMetadata;
    const context = { kind: 'accessor', name: 'size', metadata, access: { get: () => undefined }, addInitializer: () => undefined };
    Property(0)({ get: () => undefined, set: () => undefined } as never, context as never);
    const { init } = Attribute()({} as never, context as never) as { init: (this: object, value: unknown) => unknown };
    const element = { size: 7, hasAttribute: vi.fn(() => true) };

    expect(init.call(element, 'initial')).toBe('initial');
    expect(element.hasAttribute).toHaveBeenCalledExactlyOnceWith('size');
  });

  it('rejects a directive, which hears no attribute, once an instance is created', () => {
    const { initializers } = decorate([Property(0), Attribute()], 'size');
    class Tint { }

    expect(() => initializers[0].call(new Tint())).toThrow('@Attribute on size of Tint is written by the attribute "size": only a component hears its attributes, while the inputs of a directive are bound by the templates');
    expect(() => initializers[0].call({ [INITIALIZE]: () => undefined })).not.toThrow();
  });
});

describe('types of @Attribute', () => {
  /**
   * Applies `@Attribute` as TypeScript checks it on an accessor of the given type.
   */
  function check<Value extends InputSignal<unknown, unknown>>(decorator: (target: ClassAccessorDecoratorTarget<BindingHost, Value>, context: ClassAccessorDecoratorContext<BindingHost, Value>) => void): typeof decorator {
    return decorator;
  }

  it('requires the conversion to give a value the input takes', () => {
    const typed = () => [
      check<InputSignal<number>>(Attribute()),
      check<InputSignal<number>>(Attribute('size')),
      check<InputSignal<Date | null>>(Attribute(value => new Date(value))),
      check<InputSignal<number, string>>(Attribute(value => value)),
      // @ts-expect-error the input takes no string
      check<InputSignal<number>>(Attribute(value => value))
    ];

    expect(typed).toBeTypeOf('function');
  });
});
