// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { createInjector, DIToken, inject, Provide, ProvideIn, provideOn, provideRoot, resetRoot } from '../public-api';
import { inspectProviders } from './index';

let tags = 0;

/**
 * Connects an element whose class declares the given providers.
 */
function connect(providers: readonly unknown[], parent: ParentNode): HTMLElement {
  const Element = class extends HTMLElement { };
  (Provide(providers as never) as unknown as (target: object, context: object) => void)(Element, {});
  customElements.define(`x-inspected-${tags++}`, Element);
  const element = new Element();
  parent.append(element);
  return element;
}

/**
 * Lists the providers a node finds, by the kind of their level.
 */
const inspected = (node: Node) => inspectProviders(node).map(({ kind, node, providers }) => [
  kind, node.nodeName.toLowerCase(), ...providers.map(({ token, kind, multi, hidden, created, value }) => [token, kind, ...(multi ? ['multi'] : []), ...(hidden ? ['hidden'] : []), ...(created ? [value] : [])])
]);

const theme = new DIToken<string | undefined>('theme');
const plugins = new DIToken<readonly string[], true>('plugins', { multi: true });
const locale = new DIToken<string>('locale', { factory: () => 'it' });

class Cart { }

class Session { }
ProvideIn('root')(Session);

afterEach(() => {
  resetRoot();
  document.body.replaceChildren();
});

describe('inspectProviders()', () => {
  it('lists nothing where nothing provides', () => {
    expect(inspectProviders(document.body)).toEqual([]);
    expect(inspectProviders(document)).toEqual([]);
  });

  it('lists the providers of the elements above a node, through the shadow roots, without creating their values', () => {
    const outer = connect([{ token: theme, value: 'dark' }, Cart], document.body);
    const inner = connect([{ token: theme, factory: () => undefined }], outer.attachShadow({ mode: 'open' }));
    const node = inner.appendChild(document.createElement('p'));

    expect(inspected(node)).toEqual([
      ['element', inner.localName, ['theme', 'factory']],
      ['element', outer.localName, ['theme', 'value', 'hidden', 'dark'], ['Cart', 'class']]
    ]);

    const cart = inject(node, Cart);
    inject(node, theme);
    expect(inspected(node)).toEqual([
      ['element', inner.localName, ['theme', 'factory', undefined]],
      ['element', outer.localName, ['theme', 'value', 'hidden', 'dark'], ['Cart', 'class', cart]]
    ]);
    expect(inspectProviders(node)[1].node).toBe(outer);
  });

  it('marks what a later provider of the level hides, the elements of an array apart, and an alias as never created', () => {
    const element = connect([{ token: theme, value: 'a' }, { token: theme, value: 'b' }, { token: plugins, value: 'x' }, { token: plugins, factory: () => 'y' }, Cart, { token: Session, existing: Cart }], document.body);
    inject(element, Session);
    const cart = inject(element, Cart);

    expect(inspected(element)).toEqual([['element', element.localName,
      ['theme', 'value', 'hidden', 'a'], ['theme', 'value', 'b'], ['plugins', 'value', 'multi', 'x'], ['plugins', 'factory', 'multi'], ['Cart', 'class', cart], ['Session', 'existing']
    ]]);
  });

  it('lists the injectors out of the DOM given to a node once, for the outer element, where the lookups read them', () => {
    const outer = document.body.appendChild(document.createElement('section'));
    const inner = outer.appendChild(document.createElement('p'));
    const parent = createInjector([{ token: theme, value: 'parent' }], outer);
    const injector = createInjector([{ token: locale, value: 'en' }], parent);
    provideOn(inner, injector);
    provideOn(outer, parent);

    expect(inspected(inner)).toEqual([['injector', 'p', ['locale', 'value', 'en']], ['injector', 'section', ['theme', 'value', 'parent']]]);
  });

  it('gives as hidden the provider of an injector shared with an outer element, when an element between the two wins over it', () => {
    const outer = document.body.appendChild(document.createElement('section'));
    const layout = connect([{ token: theme, value: 'layout' }], outer);
    const inner = layout.appendChild(document.createElement('p'));
    const parent = createInjector([{ token: theme, value: 'parent' }], document);
    provideOn(outer, parent);
    provideOn(inner, createInjector([{ token: locale, value: 'en' }], parent));

    expect(inject(inner, theme)).toBe('layout');
    expect(inspected(inner)).toEqual([
      ['injector', 'p', ['locale', 'value', 'en']], ['element', layout.localName, ['theme', 'value', 'layout']], ['injector', 'section', ['theme', 'value', 'hidden', 'parent']]
    ]);
  });

  it('tells how a provider has its value by what its fields hold, not by the ones it names', () => {
    const unused = { value: undefined, class: undefined, factory: undefined, existing: undefined };
    const element = connect([{ ...unused, token: theme, factory: () => 'made' }, { ...unused, token: Cart, class: Cart }, { ...unused, token: Session, existing: Cart }, { ...unused, token: locale, value: 'en' }], document.body);

    expect(inspected(element)).toEqual([['element', element.localName, ['theme', 'factory'], ['Cart', 'class'], ['Session', 'existing'], ['locale', 'value', 'en']]]);
  });

  it('lists the root last, what nothing declares there once its value exists', () => {
    void provideRoot([{ token: theme, factory: () => undefined }, { token: plugins, value: 'x' }, { token: plugins, factory: () => 'y' }]);
    expect(inspected(document.body)).toEqual([['root', '#document', ['theme', 'factory'], ['plugins', 'value', 'multi', 'x'], ['plugins', 'factory', 'multi']]]);

    inject(document.body, theme);
    inject(document.body, plugins);
    inject(document.body, locale);
    const session = inject(document.body, Session);
    expect(inspected(document.body)).toEqual([['root', '#document',
      ['theme', 'factory', undefined], ['plugins', 'value', 'multi', 'x'], ['plugins', 'factory', 'multi', 'y'], ['locale', 'factory', 'it'], ['Session', 'class', session]
    ]]);
  });

  it('gives the elements of an array of the root created before one failed', () => {
    void provideRoot([{ token: plugins, factory: () => 'x' }, { token: plugins, factory: () => { throw new Error('no'); } }]);
    expect(() => inject(document.body, plugins)).toThrow('no');

    expect(inspected(document.body)).toEqual([['root', '#document', ['plugins', 'factory', 'multi', 'x'], ['plugins', 'factory', 'multi']]]);
  });
});
