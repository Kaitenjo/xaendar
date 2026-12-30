// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { INTERNAL_HOST_ATTRIBUTES } from '../../costants';
import type { InputSignal } from '../../signals/types/input-signal.type';
import type { WebComponentMetadata } from '../../types/web-component/web-component-metadata.type';
import { checkHostUrl } from '../../utils/url-check/url-check.util';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { Reflected } = await import('./reflected.decorator');
const { Property } = await import('../property/property.decorator');
const { Model } = await import('../model/model.decorator');
const { StructuralDirective } = await import('../../models/structural-directive/structural-directive');

/**
 * Applies decorators to the accessor of the given name, in the order the decorators of a class apply them, the one
 * written last first: `decorators` lists them in that order.
 */
function decorate(decorators: unknown[], name = 'label'): { metadata: WebComponentMetadata, read: (element: object) => unknown, initializers: Array<(this: object) => void> } {
  const metadata = {} as WebComponentMetadata;
  const initializers = new Array<(this: object) => void>();
  const storage = new WeakMap<object, unknown>();
  type Target = { get(this: object): unknown, set(this: object, value: unknown): void };
  let target: Target = { get(this: object): unknown { return storage.get(this); }, set(this: object, value: unknown): void { storage.set(this, value); } };
  const read = (element: object) => target.get.call(element);
  const context = { kind: 'accessor', name, static: false, metadata, access: { get: read }, addInitializer: (initializer: (this: object) => void) => initializers.push(initializer) };
  for (const decorator of decorators) {
    target = (decorator as (target: unknown, context: unknown) => Target | undefined)(target, context) ?? target;
  }

  return { metadata, read, initializers };
}

describe('Reflected decorator', () => {
  it('reflects the input on the attribute of its name in kebab-case, read through the accessor', () => {
    const { metadata, read } = decorate([Property(false), Reflected()], 'showValue');
    const element = {};
    const [binding] = metadata[INTERNAL_HOST_ATTRIBUTES]!;

    expect(binding).toEqual({ name: 'show-value', kind: 'attribute', member: 'showValue', read: expect.any(Function), check: checkHostUrl });
    expect(binding.read(element as never)).toBe(read(element));
  });

  it('reflects the input on its alias, or on the attribute it names', () => {
    const aliased = decorate([Property<InputSignal<string>, string, string, never>('', { alias: 'userId' as never }), Reflected()]);
    const named = decorate([Property(0), Reflected('data-size')]);

    expect(aliased.metadata[INTERNAL_HOST_ATTRIBUTES]![0].name).toBe('user-id');
    expect(named.metadata[INTERNAL_HOST_ATTRIBUTES]![0].name).toBe('data-size');
  });

  it('reflects a required input and a model', () => {
    expect(decorate([Property.required(), Reflected()], 'level').metadata[INTERNAL_HOST_ATTRIBUTES]![0].name).toBe('level');
    expect(decorate([Model(false), Reflected()], 'checked').metadata[INTERNAL_HOST_ATTRIBUTES]![0].name).toBe('checked');
  });

  it('rejects the classes and the style, which @HostAttribute binds, and the attributes the browser runs', () => {
    for (const name of ['class', 'style', 'part', 'class.on', 'style.width.px', 'part.on']) {
      expect(() => decorate([Property(false), Reflected(name)])).toThrow(`@Reflected on label reflects the input on "${name}": it names an attribute, while the classes, the style and the parts are bound with @HostAttribute`);
    }

    expect(() => decorate([Property(''), Reflected('onclick')])).toThrow('@HostAttribute(\'onclick\') writes code the browser runs');
  });

  it('rejects an accessor without @Property or @Model written below it', () => {
    expect(() => decorate([Reflected()], 'open')).toThrow('@Reflected on open decorates no input: write it above the @Property or @Model of the accessor');
  });

  it('rejects a structural directive, which holds no element, once an instance is created', () => {
    class Gate extends StructuralDirective {
      public shouldRender(): boolean {
        return true;
      }
    }
    const { initializers } = decorate([Property(false), Reflected()], 'open');

    expect(() => initializers[0].call(new Gate())).toThrow('@Reflected on open of Gate reflects the input on "open": a structural directive holds no element to write the attribute on');
    expect(() => initializers[0].call({})).not.toThrow();
  });
});
