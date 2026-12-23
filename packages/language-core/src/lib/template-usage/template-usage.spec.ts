import { type ASTNode, type AttributeNode, type ComponentMetadata, type ComponentOrDirectiveMetadata, createRegistry, createRuntimeCall, type ElementNode, parseTemplate, type SymbolImport, transformTemplate } from '@xaendar/compiler';
import { fakeExtension } from '@xaendar/compiler/testing';
import { i18nExtension } from '@xaendar/i18n/compiler';
import { describe, expect, it } from 'vitest';
import { getTemplateUsage } from './template-usage';

const child = { type: 'component', selector: 'x-child', properties: new Map([['label', {}], ['size', {}]]) } as unknown as ComponentMetadata;
const copy = { type: 'component', selector: 'x-copy', extends: 'button', properties: new Map([['label', {}]]) } as unknown as ComponentMetadata;
const directive = { type: 'directive', selector: 'tip' } as ComponentOrDirectiveMetadata;

/**
 * An imported symbol.
 */
const symbol = (local: string, reactive: boolean) => ({ local, reactive }) as SymbolImport;

/**
 * Reads the usage of a template rendering the child.
 */
const usageOf = (source: string, reactiveMembers: readonly string[] = [], symbols: readonly SymbolImport[] = [], shadowingMembers: readonly string[] = []) => getTemplateUsage(parseTemplate(source), [child, copy, directive], symbols, { reactiveMembers, shadowingMembers });

/**
 * Reads the first component a template renders, without the metadata.
 */
const firstUsage = (source: string, reactiveMembers?: readonly string[]) => {
  const { component: _component, ...usage } = usageOf(source, reactiveMembers).components[0];
  return usage;
};

describe('getTemplateUsage', () => {
  describe('the logic', () => {
    it.each([
      ['elements, texts and blocks', '<p class="a">{ title() }</p>@if (a) { <b></b> } @for (item of items; track item) { { item } }'],
      ['a component of the project', '<x-child label="a"></x-child>'],
      ['a member named like a global', '{ status }'],
      ['a variable named like a global', '@let status = 1; { status }'],
      ['an imported name', '{ location }'],
      ['the names of members and keys', '{ user.document } { { window: 1 } }'],
      ['the types of the casts', '{ format(value as Window) }']
    ])('finds none in %s', (_case, source) => {
      expect(usageOf(source, [], [symbol('location', false)], ['status']).logic).toBeUndefined();
    });

    it.each([
      ['a listener', '<p (click)="a()"></p>', 'listens to (click)'],
      ['a directive', '<p @@tip></p>', 'applies the directive tip'],
      ['a structural directive', '<p *later></p>', 'applies the directive later'],
      ['an element ref', '<p #field></p>', 'declares the element ref #field'],
      ['a @hydrate', '@hydrate (idle) { }', 'declares a @hydrate'],
      ['a @client', '@client { }', 'declares a @client'],
      ['a @defer', '@defer (idle) { }', 'declares a @defer'],
      ['a lazy import', '@import lazy { Panel } from \'./panel\';\n<p></p>', 'imports ./panel lazily'],
      ['a custom element outside of the project', '<sl-button></sl-button>', 'renders <sl-button>, which is not a component of the project'],
      ['a customized built-in element outside of the project', '<button is="sl-copy"></button>', 'renders <button is="sl-copy">, which is not a component of the project'],
      ['an element of a scope', '<legacy:x-child></x-child>', 'renders <legacy:x-child>, an element of a scope'],
      ['a signal of a module', '{ count() }', 'reads the signal count of a module'],
      ['a global only the browser has', '{ document.title }', 'reads the global document'],
      ['a global guarded by typeof', '{ typeof document }', 'reads the global document'],
      ['a signal of a module in a value of a @case', '@switch (kind) { @case (1, count()) { } }', 'reads the signal count of a module'],
      ['a global only the browser has in a value of a @case', '@switch (width) { @case (innerWidth) { } }', 'reads the global innerWidth']
    ])('finds %s', (_case, source, logic) => {
      expect(usageOf(source, [], [symbol('count', true)]).logic).toBe(logic);
    });

    it('keeps the first logic it finds', () => {
      expect(usageOf('<p (click)="a()" #field></p>{ document.title }{ window.name }').logic).toBe('declares the element ref #field');
    });
  });

  describe('the components', () => {
    it('finds the components, not the directives or the native elements', () => {
      const { components } = usageOf('<p @@tip></p><x-child></x-child><div><x-child></x-child></div>');

      expect(components).toHaveLength(2);
      expect(components[0].component).toBe(child);
    });

    it('reads the inputs bound to values', () => {
      expect(firstUsage('<x-child label="a" other="{ b() }"></x-child>')).toEqual({ dynamic: false, placeholder: false, reactiveInputs: false, expressionInputs: [] });
      expect(firstUsage('<button is="x-copy" label="{ text }"></button>')).toEqual({ dynamic: false, placeholder: false, reactiveInputs: false, expressionInputs: ['label'] });
    });

    it('lists the inputs bound to expressions', () => {
      expect(firstUsage('<x-child label="{ text }" size="{ 1 }"></x-child>')).toEqual({ dynamic: false, placeholder: false, reactiveInputs: false, expressionInputs: ['label', 'size'] });
    });

    it.each([
      ['a call', '<x-child label="{ text() }"></x-child>'],
      ['a call in an expression', '<x-child label="{ a + format(text) }"></x-child>'],
      ['a reactive member', '<x-child label="{ total }"></x-child>'],
      ['a value in a reactive @if', '<x-child @if (open()) { label="a" }></x-child>'],
      ['a value in the @else of a reactive @if', '<x-child @if (open()) { size="1" } @else { label="a" }></x-child>'],
      ['a value in a reactive @switch', '<x-child @switch (kind()) { @case (1) { label="a" } }></x-child>'],
      ['a value nested in a reactive @if', '<x-child @if (open()) { @if (other) { label="a" } }></x-child>'],
      ['the item of a @for', '@for (item of items; track item) { <x-child label="{ item.name }"></x-child> }'],
      ['a @let', '@let name = title;<x-child label="{ name }"></x-child>'],
      ['a parameter of a template', '<template row(value: string)><x-child label="{ value }"></x-child></template>'],
      ['the error of the @error of an @await', '@await (LIMIT) { } @error (failure) { <x-child label="{ failure }"></x-child> } @await (LIMIT) { } @error { }']
    ])('tells an input depends on a signal through %s', (_case, source) => {
      expect(firstUsage(source, ['total']).reactiveInputs).toBe(true);
    });

    it.each([
      ['a member of an object', '<x-child label="{ user.total }"></x-child>'],
      ['a constant @if', '<x-child @if (open) { label="a" }></x-child>'],
      ['a constant @switch', '<x-child @switch (kind) { @case (1) { label="a" } }></x-child>'],
      ['a reactive @if binding no input', '<x-child @if (open()) { other="a" }></x-child>'],
      ['an @else without a condition', '<x-child @if (open) { size="1" } @else { label="a" }></x-child>']
    ])('tells an input is constant through %s', (_case, source) => {
      expect(firstUsage(source, ['total']).reactiveInputs).toBe(false);
    });

    it.each([
      ['a reactive @if', '@if (open()) { <x-child></x-child> }'],
      ['the @else of a reactive @if', '@if (open()) { } @else { <x-child></x-child> }'],
      ['the @else if of a reactive @if', '@if (open()) { } @else if (other) { <x-child></x-child> }'],
      ['a reactive @else if', '@if (open) { } @else if (other()) { <x-child></x-child> }'],
      ['a reactive @for', '@for (item of items(); track item) { <x-child></x-child> }'],
      ['the @empty of a reactive @for', '@for (item of items(); track item) { } @empty { <x-child></x-child> }'],
      ['a reactive @switch', '@switch (kind()) { @case (1) { <x-child></x-child> } }'],
      ['a @default of a reactive @switch', '@switch (kind()) { @default { <x-child></x-child> } }'],
      ['a <template>', '<template row()><x-child></x-child></template>'],
      ['the content of a standard <template>', '<template><div><x-child></x-child></div></template>'],
      ['a customized built-in element in the content of a standard <template>', '<template><button is="x-copy"></button></template>'],
      ['a @client', '@client { <x-child></x-child> }'],
      ['a @try', '@try { <x-child></x-child> } @catch { }'],
      ['a @catch', '@try { } @catch (error) { <x-child></x-child> }'],
      ['a @defer', '@defer (idle) { <x-child></x-child> }'],
      ['the @placeholder of a @defer', '@defer (idle) { } @placeholder { <x-child></x-child> }'],
      ['the @loading of a @defer', '@defer (idle) { } @loading { <x-child></x-child> }'],
      ['the @error of a @defer', '@defer (idle) { } @error { <x-child></x-child> }'],
      ['an @await of a resource', '@await (user) { <x-child></x-child> }'],
      ['the @loading of an @await', '@await (user) { } @loading { <x-child></x-child> }'],
      ['the @error of an @await', '@await (user) { } @error { <x-child></x-child> }'],
      ['an @await of a constant, a resource of a module', '@await (LIMIT) { <x-child></x-child> }'],
      ['an @await of the resource of a member', '@await (store.user) { <x-child></x-child> }'],
      ['an element in a reactive @if', '@if (open()) { <div><x-child></x-child></div> }'],
      ['a constant @if in a reactive one', '@if (open()) { @if (other) { <x-child></x-child> } }'],
      ['a @case reading a signal', '@switch (true) { @case (open()) { <x-child></x-child> } }'],
      ['a @switch another @case of which reads a signal', '@switch (kind) { @case (1, open()) { } @case (2) { <x-child></x-child> } }'],
      ['a @case reading a variable of the template', '@let limit = size; @switch (kind) { @case (limit) { <x-child></x-child> } }']
    ])('tells the browser may create a component in %s', (_case, source) => {
      expect(firstUsage(source, ['user']).dynamic).toBe(true);
    });

    it.each([
      ['a constant @if', '@if (open) { <x-child></x-child> }'],
      ['the @else of a constant @if', '@if (open) { } @else { <x-child></x-child> }'],
      ['a constant @for', '@for (item of items; track item) { <x-child></x-child> }'],
      ['a constant @switch', '@switch (kind) { @case (1) { <x-child></x-child> } }'],
      ['a constant @switch with constant values', '@switch (kind) { @case (1, LIMIT) { <x-child></x-child> } @default { } }'],
      ['a @hydrate', '@hydrate (idle) { <x-child></x-child> }'],
      ['a <template> of an <svg>, which has no content', '<svg><template><foreignObject><x-child></x-child></foreignObject></template></svg>']
    ])('tells the server is the only one rendering a component in %s', (_case, source) => {
      expect(firstUsage(source).dynamic).toBe(false);
    });

    it('tells a component is in a @placeholder', () => {
      expect(firstUsage('@client { } @placeholder { <x-child></x-child> }')).toMatchObject({ dynamic: false, placeholder: true });
      expect(firstUsage('@if (open()) { @client { } @placeholder { <div><x-child></x-child></div> } }')).toMatchObject({ dynamic: true, placeholder: true });
    });

    it('finds nothing in the nodes rendering no component', () => {
      expect(usageOf('text { a } @let b = 1; <template row()></template> @render row()').components).toEqual([]);
    });
  });
});

describe('getTemplateUsage with extensions', () => {
  const registry = createRegistry([fakeExtension]);
  const members = { reactiveMembers: [], shadowingMembers: [] };
  const usage = (source: string, withRegistry: typeof registry | undefined = registry) => getTemplateUsage(parseTemplate(source, registry), [child], [], members, withRegistry);

  describe('the logic', () => {
    it('finds none in a node its extension says is static, which needs no browser', () => {
      expect(usage('@shout (\'quiet\') { text } @bang 2;').logic).toBeUndefined();
      expect(usage('@shout (`quiet`) { text }').logic).toBeUndefined();
    });

    it('finds a node its extension says nothing of, or says it reads the component, needs the browser', () => {
      expect(usage('@shout (name()) { text }').logic).toBe('renders @shout, a block of @acme/fake that needs the browser');
      expect(usage('@shout (\'a\') { } @shout (name) { }').logic).toBe('renders @shout, a block of @acme/fake that needs the browser');
    });

    it('finds a node it does not know, which the usage reads without the extensions, needs the browser', () => {
      expect(usage('@bang 2;', createRegistry()).logic).toBe('renders @bang, a block of @acme/fake that needs the browser');
    });

    it('finds the logic of what the node holds', () => {
      expect(usage('@shout (\'a\') { <b (click)="go()"></b> }').logic).toBe('listens to (click)');
    });
  });

  it('finds the call of a function an extension writes, which may read a signal, in an attribute or in the content', () => {
    const nodes = parseTemplate('<p title="a"></p>') as [ElementNode];
    const [paragraph] = nodes;
    const call = (args: readonly string[]) => createRuntimeCall({ module: '@acme/texts', name: '_text' }, args, paragraph.span);
    const withTitle = (value: AttributeNode['value']): ASTNode[] => [{ ...paragraph, attributes: [{ ...paragraph.attributes[0], value }] }];

    expect(getTemplateUsage(nodes, [], [], members, registry).logic).toBeUndefined();
    expect(getTemplateUsage(withTitle(call(['1'])), [], [], members, registry).logic).toBe('calls _text of @acme/texts, which an extension writes and may read a signal');
    expect(getTemplateUsage([call([])], [], [], members, registry).logic).toBe('calls _text of @acme/texts, which an extension writes and may read a signal');
  });

  it('finds what the messages of a build holding every locale render: each component once, as one the browser renders again', () => {
    const i18n = createRegistry([i18nExtension]);
    const template = '<p i18n="@@a">See <x-child label="{ name() }"></x-child> and <b>it</b></p>@plural (count(), \'@@b\') { @one { <x-child></x-child> } @other { many } }';
    const read = (options: unknown) => getTemplateUsage(transformTemplate(template, parseTemplate(template, i18n), { extensions: i18n, extensionOptions: { '@xaendar/i18n': options } }), [child], [], { reactiveMembers: ['name'], shadowingMembers: [] }, i18n);

    const { logic, components } = read({ mode: 'runtime', sourceLocale: 'en' });
    expect(logic).toMatch(/^calls _\w+ of @xaendar\/i18n, which an extension writes and may read a signal$/);
    expect(components.map(({ component, dynamic, reactiveInputs }) => [component, dynamic, reactiveInputs])).toEqual([[child, true, true], [child, true, false]]);
  });

  describe('the components', () => {
    it('reads a component in a node that needs the browser as one the browser renders again', () => {
      expect(usage('@shout (name()) { <x-child></x-child> } @other { <x-child></x-child> }').components.map(({ dynamic }) => dynamic)).toEqual([true, true]);
    });

    it('reads a component in a static node as the node is placed', () => {
      expect(usage('@shout (\'a\') { <x-child></x-child> }').components.map(({ dynamic }) => dynamic)).toEqual([false]);
      expect(usage('<x-child></x-child>@shout (\'a\') { <x-child></x-child> }@try { @shout (\'b\') { <x-child></x-child> } } @catch { }').components.map(({ dynamic }) => dynamic)).toEqual([false, false, true]);
    });

    it('reads the variable the scope of a node declares as one that may come from a signal', () => {
      expect(usage('@shout (\'a\') { <x-child label="{ loud }"></x-child> }').components[0].reactiveInputs).toBe(true);
    });
  });
});
