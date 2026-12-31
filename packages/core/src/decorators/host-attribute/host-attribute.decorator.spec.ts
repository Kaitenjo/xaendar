// @vitest-environment happy-dom
import { parseStyleDeclarations } from '@xaendar/internals';
import type { Signal } from '@xaendar/reactivity';
import { describe, expect, it, vi } from 'vitest';
import { INTERNAL_HOST_ATTRIBUTES } from '../../costants';
import type { CustomDirective } from '../../models/custom-directive/custom-directive';
import type { WebComponentMetadata } from '../../types/web-component/web-component-metadata.type';
import { checkHostUrl } from '../../utils/url-check/url-check.util';
import { _HostAttribute, _HostStyle, _HostStyling, _HostUrlAttribute, HostAttribute } from './host-attribute.decorator';

// `DEV_MODE` read through a getter, so that a spec checks the short message of a build for production
const devMode = vi.hoisted(() => ({ value: true }));
vi.mock('../../utils/dev-mode/dev-mode.util', async importOriginal => ({ ...await importOriginal<object>(), get DEV_MODE() {
  return devMode.value;
} }));


/**
 * Applies `@HostAttribute(name)` to a member, as the decorators of a class do, storing the binding in `metadata`.
 */
function decorate(name: string, metadata: DecoratorMetadataObject = {}, member = 'value', isStatic = false, decorator: (name: string) => unknown = HostAttribute): WebComponentMetadata {
  const context = { kind: 'field', name: member, private: member.startsWith('#'), static: isStatic, metadata, access: { get: (owner: Record<string, unknown>) => owner[member] } };
  (decorator(name) as (value: undefined, context: unknown) => void)(undefined, context);

  return metadata as WebComponentMetadata;
}

describe('HostAttribute decorator', () => {
  it('stores an attribute binding, reading the decorated member', () => {
    const [binding] = decorate('aria-label')[INTERNAL_HOST_ATTRIBUTES]!;

    expect(binding).toEqual({ name: 'aria-label', kind: 'attribute', member: 'value', read: expect.any(Function), check: checkHostUrl });
    expect(binding.read({ value: 'Close' } as never)).toBe('Close');
  });

  it('stores the same binding through the function holding only what a name needs, checking the URLs of the ones that may hold any', () => {
    const bindingOf = (name: string, decorator: (name: string) => unknown) => decorate(name, {}, 'value', false, decorator)[INTERNAL_HOST_ATTRIBUTES]![0];

    expect(bindingOf('href', _HostUrlAttribute)).toEqual({ ...bindingOf('href', HostAttribute), read: expect.any(Function) });
    expect(bindingOf('role', _HostAttribute)).toEqual({ name: 'role', kind: 'attribute', member: 'value', read: expect.any(Function) });
    for (const name of ['class', 'part', 'class.on', 'part.tab', 'style.width.px']) {
      expect(bindingOf(name, _HostStyling)).toEqual({ ...bindingOf(name, HostAttribute), read: expect.any(Function) });
    }

    expect(bindingOf('style', _HostStyle as typeof HostAttribute)).toEqual({ name: '', kind: 'style', parse: parseStyleDeclarations, member: 'value', read: expect.any(Function) });
    expect(() => _HostAttribute('onclick')).toThrow('@HostAttribute(\'onclick\')');
  });

  it('stores a class binding for a name starting with class.', () => {
    expect(decorate('class.is-active')[INTERNAL_HOST_ATTRIBUTES]).toEqual([{ name: 'is-active', kind: 'class', member: 'value', read: expect.any(Function) }]);
  });

  it('stores a style binding for a name starting with style., in kebab-case or camelCase, with its unit, or a custom property', () => {
    expect(decorate('style.width.px')[INTERNAL_HOST_ATTRIBUTES]).toEqual([{ name: 'width', kind: 'style', unit: 'px', member: 'value', read: expect.any(Function) }]);
    expect(decorate('style.backgroundColor')[INTERNAL_HOST_ATTRIBUTES]).toEqual([{ name: 'background-color', kind: 'style', member: 'value', read: expect.any(Function) }]);
    expect(decorate('style.--accent')[INTERNAL_HOST_ATTRIBUTES]).toEqual([{ name: '--accent', kind: 'style', member: 'value', read: expect.any(Function) }]);
  });

  it('stores a vendor-prefixed style property written in kebab-case or in camelCase, its prefix starting with a hyphen', () => {
    expect(decorate('style.-webkit-line-clamp')[INTERNAL_HOST_ATTRIBUTES]).toEqual([{ name: '-webkit-line-clamp', kind: 'style', member: 'value', read: expect.any(Function) }]);
    expect(decorate('style.webkitLineClamp')[INTERNAL_HOST_ATTRIBUTES]).toEqual([{ name: '-webkit-line-clamp', kind: 'style', member: 'value', read: expect.any(Function) }]);
    expect(decorate('style.-moz-tab-size.px')[INTERNAL_HOST_ATTRIBUTES]).toEqual([{ name: '-moz-tab-size', kind: 'style', unit: 'px', member: 'value', read: expect.any(Function) }]);
  });

  it('adds the bindings of a class to the ones of its parent, leaving the parent untouched', () => {
    const parent = decorate('role');
    decorate('title', parent, 'label');
    const child = decorate('class.on', Object.create(parent));

    expect(parent[INTERNAL_HOST_ATTRIBUTES]!.map(({ name }) => name)).toEqual(['role', 'title']);
    expect(child[INTERNAL_HOST_ATTRIBUTES]!.map(({ name }) => name)).toEqual(['role', 'title', 'on']);
  });

  it('replaces the binding of its parent a class declares again on the member it overrides, whatever the unit', () => {
    const parent = decorate('role');
    decorate('style.width.px', parent);
    const child = decorate('role', Object.create(parent));
    decorate('style.width.%', child);

    expect(child[INTERNAL_HOST_ATTRIBUTES]!.map(({ name, unit }) => [name, unit])).toEqual([['role', undefined], ['width', '%']]);
    expect(child[INTERNAL_HOST_ATTRIBUTES]![0]).not.toBe(parent[INTERNAL_HOST_ATTRIBUTES]![0]);
    expect(parent[INTERNAL_HOST_ATTRIBUTES]!.map(({ name, unit }) => [name, unit])).toEqual([['role', undefined], ['width', 'px']]);
  });

  it('keeps the binding of its parent a class declares on another member, or of another attribute', () => {
    const parent = decorate('role');
    const child = decorate('role', Object.create(parent), 'other');
    decorate('title', child);

    expect(child[INTERNAL_HOST_ATTRIBUTES]!.map(({ name, member }) => [name, member])).toEqual([['role', 'value'], ['role', 'other'], ['title', 'value']]);
  });

  it('tells a private member from the one of the same name of its parent, which it does not override', () => {
    const parent = decorate('role', {}, '#value');
    decorate('class.on', parent, '#on');
    const child = decorate('role', Object.create(parent), '#value');

    expect(child[INTERNAL_HOST_ATTRIBUTES]!.map(({ name }) => name)).toEqual(['role', 'on', 'role']);
    expect(() => decorate('class.on', child, '#on')).toThrow('@HostAttribute(\'class.on\') on #on binds the class on, which another member binds already');
  });

  it('stores a part binding for a name starting with part., and the string of part without name', () => {
    expect(decorate('part.selected')[INTERNAL_HOST_ATTRIBUTES]).toEqual([{ name: 'selected', kind: 'part', member: 'value', read: expect.any(Function) }]);
    expect(decorate('part')[INTERNAL_HOST_ATTRIBUTES]).toEqual([{ name: '', kind: 'part', member: 'value', read: expect.any(Function) }]);
  });

  it('throws for a part naming nothing, or a name exportparts could not forward', () => {
    expect(() => HostAttribute('part.')).toThrow('@HostAttribute(\'part.\') names no part');
    for (const name of ['part.a b', 'part.a,b', 'part.a:b']) {
      expect(() => HostAttribute(name)).toThrow(`@HostAttribute('${name}') names a part holding whitespace, a comma or a colon, which exportparts could not forward`);
    }
  });

  it('throws for a name naming no attribute or no class', () => {
    expect(() => HostAttribute('')).toThrow('@HostAttribute(\'\') names no attribute');
    expect(() => HostAttribute('class.')).toThrow('@HostAttribute(\'class.\') names no class');
    expect(() => HostAttribute('style.')).toThrow('@HostAttribute(\'style.\') names no style property');
    expect(() => HostAttribute('style.width.px.em')).toThrow('@HostAttribute(\'style.width.px.em\') names no style property');
  });

  it('throws a short message in a build for production', () => {
    devMode.value = false;
    try {
      expect(() => HostAttribute('style.')).toThrow(new Error('@HostAttribute(\'style.\')'));
    } finally {
      devMode.value = true;
    }
  });

  it('throws for an attribute the browser runs, whatever its case', () => {
    expect(() => HostAttribute('onClick')).toThrow('@HostAttribute(\'onClick\') writes code the browser runs from a value of the application: listen to the click event instead, or set "security": { "rejectUnsafeBindings": false } in xaendar.json to allow it.');
    expect(() => HostAttribute('srcdoc')).toThrow('@HostAttribute(\'srcdoc\') writes a document the browser runs from a value of the application: bind the src of a page instead');
  });

  it('throws for a static member', () => {
    expect(() => decorate('role', {}, 'role', true)).toThrow('@HostAttribute(\'role\') cannot decorate the static member role');
  });

  it('stores the strings of class and style, without name', () => {
    expect(decorate('class')[INTERNAL_HOST_ATTRIBUTES]).toEqual([{ name: '', kind: 'class', member: 'value', read: expect.any(Function) }]);
    expect(decorate('style')[INTERNAL_HOST_ATTRIBUTES]).toEqual([{ name: '', kind: 'style', parse: parseStyleDeclarations, member: 'value', read: expect.any(Function) }]);
  });

  it('throws for a unit CSS does not have', () => {
    expect(() => HostAttribute('style.width.foo')).toThrow('@HostAttribute(\'style.width.foo\') sets width in "foo", which is not a unit of CSS');
  });

  it('throws when the class binds the same class, property or string twice', () => {
    const metadata = decorate('class.on', {}, 'first');
    expect(() => decorate('class.on', metadata, 'second')).toThrow('@HostAttribute(\'class.on\') on second binds the class on, which another member binds already');
    decorate('style.width.px', metadata, 'width');
    expect(() => decorate('style.width', metadata, 'other')).toThrow('binds the style property width, which another member binds already');
    decorate('style', metadata, 'layout');
    expect(() => decorate('style', metadata, 'again')).toThrow('binds the string of style, which another member binds already');
    decorate('part.on', metadata, 'part');
    expect(() => decorate('part.on', metadata, 'twice')).toThrow('binds the part on, which another member binds already');
    expect(() => decorate('role', decorate('role', {}, 'one'), 'two')).not.toThrow();
  });
});

describe('types of @HostAttribute', () => {
  /**
   * The context TypeScript passes the decorator of a field of a directive holding a value of a type: calling a decorator
   * with it checks it as TypeScript checks a decorator applied to the field. Never called.
   */
  const contextOf = <Value>() => undefined as unknown as ClassFieldDecoratorContext<CustomDirective, Value> & { metadata: WebComponentMetadata };

  it('types the member by the name: strings for class and style, numbers for a property with a unit', () => {
    const check = () => {
      HostAttribute('class')(undefined, contextOf<string | null>());
      HostAttribute('style')(undefined, contextOf<Signal<string | undefined>>());
      HostAttribute('style.width.px')(undefined, contextOf<number>());
      HostAttribute('style.color')(undefined, contextOf<string | number | null>());
      HostAttribute('style.--size')(undefined, contextOf<number>());
      HostAttribute('class.on')(undefined, contextOf<{ any: true }>());
      HostAttribute('aria-hidden')(undefined, contextOf<boolean>());
      HostAttribute('part')(undefined, contextOf<string | undefined>());
      HostAttribute('part.selected')(undefined, contextOf<boolean>());
      // @ts-expect-error the string of part is a string
      HostAttribute('part')(undefined, contextOf<boolean>());
      // @ts-expect-error the string of class is a string
      HostAttribute('class')(undefined, contextOf<number>());
      // @ts-expect-error a property with a unit takes a number
      HostAttribute('style.width.px')(undefined, contextOf<string>());
      // @ts-expect-error a property takes a string or a number
      HostAttribute('style.color')(undefined, contextOf<boolean>());
    };

    expect(check).toBeTypeOf('function');
  });
});
