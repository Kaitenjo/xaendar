import type { Function, MethodDecorator } from '@xaendar/types';
import { describe, expect, it, vi } from 'vitest';
import { INTERNAL_BIND_HOST_LISTENERS, INTERNAL_HOST_LISTENERS } from '../../costants';
import { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { WebComponentMetadata } from '../../types/web-component/web-component-metadata.type';
import { _HostListener, HostListener } from './host-listener.decorator';

/**
 * Applies `@HostListener(name, options)` to a method, as the decorators of a class do, storing the listener in
 * `metadata`.
 */
function decorate(name: string, options?: AddEventListenerOptions, metadata: DecoratorMetadataObject = {}, isStatic = false, member = 'handle'): WebComponentMetadata {
  const context = { kind: 'method', name: member, private: member.startsWith('#'), static: isStatic, metadata, access: { get: (owner: Record<string, unknown>) => owner[member] } };
  (HostListener(name, options) as unknown as (value: unknown, context: unknown) => void)(() => undefined, context);

  return metadata as WebComponentMetadata;
}

describe('HostListener decorator', () => {
  it('stores a listener of the host element with its options, reading the decorated method', () => {
    const handle = () => undefined;
    const [listener] = decorate('keydown', { passive: true })[INTERNAL_HOST_LISTENERS]!;

    expect(listener).toEqual({ name: 'keydown', options: { passive: true }, member: 'handle', read: expect.any(Function) });
    expect(listener.read({ handle } as never)).toBe(handle);
  });

  it('stores a listener of the window or of the document for a name prefixed by window: or document:', () => {
    expect(decorate('window:resize')[INTERNAL_HOST_LISTENERS]).toEqual([{ name: 'resize', target: 'window', start: expect.any(Function), options: undefined, member: 'handle', read: expect.any(Function) }]);
    expect(decorate('document:keydown')[INTERNAL_HOST_LISTENERS]).toEqual([{ name: 'keydown', target: 'document', start: expect.any(Function), options: undefined, member: 'handle', read: expect.any(Function) }]);
    expect(decorate('visualViewport:resize')[INTERNAL_HOST_LISTENERS]).toEqual([{ name: 'resize', target: 'visualViewport', start: expect.any(Function), options: undefined, member: 'handle', read: expect.any(Function) }]);
    expect(decorate('htmx:load')[INTERNAL_HOST_LISTENERS]).toEqual([{ name: 'htmx:load', options: undefined, member: 'handle', read: expect.any(Function) }]);
  });

  it('stores the key of a key event, listening to its event', () => {
    expect(decorate('keydown.enter')[INTERNAL_HOST_LISTENERS]).toEqual([{ name: 'keydown', options: undefined, key: { event: 'keydown', key: 'enter', modifiers: 0 }, isKey: expect.any(Function), member: 'handle', read: expect.any(Function) }]);
    expect(decorate('document:keyup.shift.esc', { capture: true })[INTERNAL_HOST_LISTENERS]).toEqual([
      { name: 'keyup', target: 'document', start: expect.any(Function), options: { capture: true }, key: { event: 'keyup', key: 'escape', modifiers: 8 }, isKey: expect.any(Function), member: 'handle', read: expect.any(Function) }
    ]);
    expect(decorate('keydown.code.keyA')[INTERNAL_HOST_LISTENERS]).toEqual([{ name: 'keydown', options: undefined, key: { event: 'keydown', key: 'keya', modifiers: 0, code: true }, isKey: expect.any(Function), member: 'handle', read: expect.any(Function) }]);
  });

  it('throws for a key event naming no key or a modifier that does not exist', () => {
    expect(() => HostListener('keydown.')).toThrow('@HostListener(\'keydown.\'): The key event "keydown." names no key: write it after the last dot, e.g. keydown.enter');
    expect(() => HostListener('window:keydown.ctrl.s')).toThrow('@HostListener(\'window:keydown.ctrl.s\'): "ctrl" is not a modifier of the key event "keydown.ctrl.s": alt, control, meta, shift or code');
  });

  it('reads the key of a key event in production too, without checking its name', async () => {
    vi.stubGlobal('__XAENDAR_DEV__', false);
    vi.resetModules();
    const { HostListener: ProductionHostListener } = await import('./host-listener.decorator');
    vi.unstubAllGlobals();
    vi.resetModules();
    const metadata: DecoratorMetadataObject = {};
    const context = { kind: 'method', name: 'handle', static: false, metadata, access: { get: () => undefined } };
    (ProductionHostListener('keydown.enter') as unknown as (value: unknown, context: unknown) => void)(() => undefined, context);

    expect((metadata as WebComponentMetadata)[INTERNAL_HOST_LISTENERS]).toEqual([expect.objectContaining({ name: 'keydown', key: { event: 'keydown', key: 'enter', modifiers: 0 } })]);
    expect(() => ProductionHostListener('keydown.ctrl.s')).not.toThrow();
  });

  it('replaces the listener of its parent a class declares again on the method it overrides, which both would call', () => {
    const parent = decorate('click');
    decorate('document:keydown.enter', { once: true }, parent);
    const child = decorate('click', undefined, Object.create(parent));
    decorate('document:keydown.enter', { once: true }, child);

    expect(child[INTERNAL_HOST_LISTENERS]).toHaveLength(2);
    expect(child[INTERNAL_HOST_LISTENERS]![0]).not.toBe(parent[INTERNAL_HOST_LISTENERS]![0]);
    expect(child[INTERNAL_HOST_LISTENERS]![1]).not.toBe(parent[INTERNAL_HOST_LISTENERS]![1]);
    expect(parent[INTERNAL_HOST_LISTENERS]).toHaveLength(2);
  });

  it('keeps the listener of its parent on a private method of the same name, which the one of the class does not override', () => {
    const parent = decorate('keydown', undefined, {}, false, '#onKey');
    const child = decorate('keydown', undefined, Object.create(parent), false, '#onKey');

    expect(child[INTERNAL_HOST_LISTENERS]).toHaveLength(2);
    expect(child[INTERNAL_HOST_LISTENERS]![0]).toBe(parent[INTERNAL_HOST_LISTENERS]![0]);
  });

  it('keeps the listener of its parent a class declares on another method, or with another event, target, key or options', () => {
    const parent = decorate('click');
    const child = Object.create(parent) as DecoratorMetadataObject;
    decorate('click', undefined, child, false, 'other');
    decorate('click', { capture: true }, child);
    decorate('click', { once: true }, child);
    decorate('click', { passive: true }, child);
    decorate('document:click', undefined, child);
    decorate('dblclick', undefined, child);
    decorate('keydown.enter', undefined, child);
    decorate('keydown.escape', undefined, child);
    decorate('keydown.shift.escape', undefined, child);
    decorate('keydown.code.escape', undefined, child);
    decorate('keydown.escape', { once: true }, child);

    expect((child as WebComponentMetadata)[INTERNAL_HOST_LISTENERS]).toHaveLength(12);
  });

  it('adds the listeners of a class to the ones of its parent, leaving the parent untouched', () => {
    const parent = decorate('click');
    const child = decorate('focus', undefined, Object.create(parent));

    expect(parent[INTERNAL_HOST_LISTENERS]!.map(({ name }) => name)).toEqual(['click']);
    expect(child[INTERNAL_HOST_LISTENERS]!.map(({ name }) => name)).toEqual(['click', 'focus']);
  });

  it.each(['', 'window:', 'document:', 'visualViewport:'])('throws for %j, which names no event', name => {
    expect(() => HostListener(name)).toThrow(`@HostListener('${name}') names no event`);
  });

  it('stores the same listener through the export for the events of the host element, throwing alike for a static method', () => {
    const decorateWith = (isStatic: boolean) => {
      const metadata: DecoratorMetadataObject = {};
      const context = { kind: 'method', name: 'handle', static: isStatic, metadata, access: { get: () => undefined } };
      (_HostListener('click', { once: true }) as unknown as (value: unknown, context: unknown) => void)(() => undefined, context);
      return metadata as WebComponentMetadata;
    };

    const metadata = decorateWith(false);
    const whole = decorate('click', { once: true });
    expect(metadata[INTERNAL_HOST_LISTENERS]).toEqual([{ ...whole[INTERNAL_HOST_LISTENERS]![0], read: expect.any(Function) }]);
    expect(metadata[INTERNAL_BIND_HOST_LISTENERS]).toBe(whole[INTERNAL_BIND_HOST_LISTENERS]);
    expect(() => decorateWith(true)).toThrow('@HostListener(\'click\') cannot decorate the static method handle');
  });

  it('throws for a static method', () => {
    expect(() => decorate('click', undefined, {}, true)).toThrow('@HostListener(\'click\') cannot decorate the static method handle');
  });
});

describe('types of @HostListener', () => {
  /**
   * The decorator of a method of a directive: assigning a decorator to it checks it as TypeScript checks a decorator
   * applied to the method.
   */
  type DecoratorOf<Method extends Function> = Function<Parameters<MethodDecorator<CustomDirective, Method, WebComponentMetadata>>, void>;

  it('types the event by its name, through the event maps of the element, of the window and of the document', () => {
    const check = () => {
      const click: DecoratorOf<(event: MouseEvent) => void> = HostListener('click');
      const anyClick: DecoratorOf<(event: Event) => void> = HostListener('click');
      const nothing: DecoratorOf<() => void> = HostListener('click');
      const keydown: DecoratorOf<(event: KeyboardEvent) => Promise<void>> = HostListener('keydown');
      const resize: DecoratorOf<(event: UIEvent) => void> = HostListener('window:resize');
      const storage: DecoratorOf<(event: StorageEvent) => void> = HostListener('window:storage');
      const keyup: DecoratorOf<(event: KeyboardEvent) => void> = HostListener('document:keyup');
      const changed: DecoratorOf<(event: CustomEvent<number>) => void> = HostListener('changed');
      const input: DecoratorOf<(event: CustomEvent<string>) => void> = HostListener('input');
      // @ts-expect-error a click is not a keyboard event
      const wrongClick: DecoratorOf<(event: KeyboardEvent) => void> = HostListener('click');
      // @ts-expect-error a resize of the window is not a storage event
      const wrongResize: DecoratorOf<(event: StorageEvent) => void> = HostListener('window:resize');
      // @ts-expect-error a keydown of the document is not a pointer event
      const wrongKeydown: DecoratorOf<(event: PointerEvent) => void> = HostListener('document:keydown');
      // @ts-expect-error the method receives an event
      const wrongValue: DecoratorOf<(value: number) => void> = HostListener('click');
      const enter: DecoratorOf<(event: KeyboardEvent) => void> = HostListener('keydown.enter');
      const escape: DecoratorOf<(event: KeyboardEvent) => void> = HostListener('document:keyup.control.escape');
      const windowKey: DecoratorOf<(event: KeyboardEvent) => void> = HostListener('window:keydown.code.keya');
      // @ts-expect-error a key event is a keyboard event
      const wrongEnter: DecoratorOf<(event: PointerEvent) => void> = HostListener('keydown.enter');
      // @ts-expect-error a key event of the document is a keyboard event
      const wrongEscape: DecoratorOf<(event: MouseEvent) => void> = HostListener('document:keydown.escape');
      return [click, anyClick, nothing, keydown, resize, storage, keyup, changed, input, wrongClick, wrongResize, wrongKeydown, wrongValue, enter, escape, windowKey, wrongEnter, wrongEscape];
    };

    expect(check).toBeTypeOf('function');
  });
});
