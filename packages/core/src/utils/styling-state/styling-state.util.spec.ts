// @vitest-environment happy-dom
import { parseStyleDeclarations } from '@xaendar/internals';
import { describe, expect, it, vi } from 'vitest';
import { HostStylingRun } from '../../models/host-styling-run/host-styling-run';
import type { _RenderStyling } from '../../types/styling/render-styling.type';
import type { StylingAttribute } from '../../types/styling/styling-attribute.type';
import type { TemplateStyling } from '../../types/styling/template-styling.type';
import { addHostRun, ensureElementSources, getElementSources } from '../element-sources/element-sources.util';
import { toRank } from '../source-rank/source-rank.util';
import { _STYLE_PROPERTIES } from '../style-properties/style-properties.util';
import { _hasStylingState, applyDirectStyling, createStylingState, enableStyleProperties, ensureStylingState, getStylingState, keepTemplateStyling, keptValues, markStyling, removeStylingSource, resolveOpinion, setHostStyling, setTemplateStyling, sharesNewKey, writeStylingAttribute } from './styling-state.util';

/**
 * Describes a binding of the template with a string and keys bound one by one, its values being the string, then the
 * values of the keys.
 */
const templateOf = (name: StylingAttribute, keys: string[] = []): _RenderStyling => ({ name, string: () => null, parse: parseStyleDeclarations, keys, values: keys.map(() => () => null), setter: () => undefined });

/**
 * Creates a run of host attributes with a string and keys bound one by one, at a level and an order.
 */
function hostOf(element: Element, attribute: StylingAttribute, tier: 1 | 2, order: number, keys: string[] = []): HostStylingRun {
  const read = () => undefined;
  return new HostStylingRun({} as never, element, attribute, [{ name: '', kind: attribute, member: attribute, read, parse: parseStyleDeclarations }, ...keys.map(name => ({ name, kind: attribute, member: name, read }))], toRank(tier, order));
}

/**
 * Gives a source the values of its string and of its keys, writing them through the state of the element.
 */
function set(element: Element, source: _RenderStyling | HostStylingRun, string: string | null, ...keys: unknown[]): void {
  const record = getElementSources(element)!;
  if (source instanceof HostStylingRun) {
    const previous = source.values;
    source.values = [string, ...keys];
    setHostStyling(element, record, source, previous);
  } else {
    setTemplateStyling(element, record, source, [string, ...keys]);
  }
}

/**
 * The style of an element.
 */
const styleOf = (element: Element) => (element as HTMLElement).style;

/**
 * All the orders a list can be visited in.
 */
function permutations<Item>(items: readonly Item[]): Item[][] {
  if (items.length <= 1) {
    return [items.slice()];
  }

  return items.flatMap((item, index) => permutations(items.filter((_other, otherIndex) => otherIndex !== index)).map(rest => [item, ...rest]));
}

// As the bindings and the host attributes of `style` do before writing
enableStyleProperties(_STYLE_PROPERTIES);

describe('styling state', () => {
  it('exists only once created, per attribute', () => {
    const element = document.createElement('div');
    expect(getStylingState(element, 'class')).toBeUndefined();
    expect(_hasStylingState(element, 'class')).toBe(false);

    const state = ensureStylingState(element, 'class');
    expect(state).toEqual([]);
    expect(ensureStylingState(element, 'class')).toBe(state);
    expect(createStylingState(element, 'class')).toBe(state);
    expect(_hasStylingState(element, 'class')).toBe(true);
    expect(_hasStylingState(element, 'style')).toBe(false);
  });

  it('resolves each class by the strongest source having an opinion: template, then directives from the last, then component, keys before strings', () => {
    const template = templateOf('class', ['t-key']);
    for (let attempt = 0; attempt < 24; attempt++) {
      const element = document.createElement('div');
      const first = hostOf(element, 'class', 1, 0, ['d-key', 'first-only']);
      const second = hostOf(element, 'class', 1, 1, ['d-key']);
      const component = hostOf(element, 'class', 2, 0, ['c-key', 't-key']);
      const writes = new Map<unknown, () => void>([
        [template, () => set(element, template, 't-string shared', false)],
        [first, () => set(element, first, 'd-string first-string', true, true)],
        [second, () => set(element, second, 'second-string', false)],
        [component, () => set(element, component, 'c-string d-key', true, true)]
      ]);
      createStylingState(element, 'class');
      const order = permutations([...writes.keys()])[attempt];
      for (let i = 0; i < order.length; i++) {
        writes.get(order[i])!();
      }

      expect([...element.classList].sort()).toEqual(['c-key', 'c-string', 'd-string', 'first-only', 'first-string', 'second-string', 'shared', 't-string']);
    }
  });

  it('resolves each part by the strongest source having an opinion, as the classes', () => {
    const element = document.createElement('div');
    const template = templateOf('part', ['selected']);
    const component = hostOf(element, 'part', 2, 0, ['selected', 'host-only']);
    createStylingState(element, 'part');
    set(element, component, 'base', true, true);
    set(element, template, 'tab', false);
    expect(element.getAttribute('part')!.split(' ').sort()).toEqual(['base', 'host-only', 'tab']);

    removeStylingSource(element, 'part', template);
    expect(element.getAttribute('part')!.split(' ').sort()).toEqual(['base', 'host-only', 'selected']);
  });

  it('resolves each property by the strongest source having an opinion, whatever the order of registration', () => {
    const template = templateOf('style');
    for (let attempt = 0; attempt < 6; attempt++) {
      const element = document.createElement('div');
      const directive = hostOf(element, 'style', 1, 0, ['width']);
      const component = hostOf(element, 'style', 2, 0, ['color']);
      const writes = new Map<unknown, () => void>([
        [template, () => set(element, template, 'gap: 4px')],
        [directive, () => set(element, directive, 'color: blue', '20px')],
        [component, () => set(element, component, 'display: flex; width: 10px; gap: 1px', 'red')]
      ]);
      createStylingState(element, 'style');
      const order = permutations([...writes.keys()])[attempt];
      for (let i = 0; i < order.length; i++) {
        writes.get(order[i])!();
      }

      const style = styleOf(element);
      expect([style.getPropertyValue('display'), style.getPropertyValue('gap'), style.getPropertyValue('width'), style.getPropertyValue('color')]).toEqual(['flex', '4px', '20px', 'blue']);
    }
  });

  it('gives back the value of the source below when a source loses its opinion or is removed, and leaves the keys of the others', () => {
    const element = document.createElement('div');
    const template = templateOf('style', ['width']);
    const component = hostOf(element, 'style', 2, 0);
    createStylingState(element, 'style');
    set(element, component, 'width: 10px; display: flex');
    set(element, template, 'gap: 4px', '20px');
    expect(styleOf(element).getPropertyValue('width')).toBe('20px');

    set(element, template, 'gap: 4px', null);
    expect(styleOf(element).getPropertyValue('width')).toBe('10px');

    set(element, template, null, '30px');
    removeStylingSource(element, 'style', component);
    expect(styleOf(element).getPropertyValue('width')).toBe('30px');
    expect(styleOf(element).getPropertyValue('display')).toBe('');
    expect(styleOf(element).getPropertyValue('gap')).toBe('');

    removeStylingSource(element, 'style', template);
    expect(styleOf(element).getPropertyValue('width')).toBe('');
    expect(getStylingState(element, 'style')).toEqual([]);

    // A source never registered is not removed
    removeStylingSource(element, 'style', {});
    expect(getStylingState(element, 'style')).toEqual([]);
  });

  it('removes a class a source makes absent, even if a source below makes it present', () => {
    const element = document.createElement('div');
    createStylingState(element, 'class');
    set(element, hostOf(element, 'class', 2, 0), 'on');
    expect(element.className).toBe('on');

    const template = templateOf('class', ['on']);
    set(element, template, null, false);
    expect(element.className).toBe('');

    set(element, template, null, null);
    expect(element.className).toBe('on');
  });

  it('leaves the keys other code wrote, removing only the ones the sources made present', () => {
    const element = document.createElement('div');
    element.classList.add('external');
    createStylingState(element, 'class');
    const template = templateOf('class', ['external', 'mine']);
    set(element, template, null, false, true);
    expect(element.className).toBe('mine');

    element.classList.add('external', 'other');
    set(element, template, 'a b', null, null);
    expect(element.className).toBe('external other a b');

    set(element, template, null, null, null);
    expect(element.className).toBe('external other');
  });

  it('writes a property with its priority, and only when the element does not hold it', () => {
    const element = document.createElement('div');
    createStylingState(element, 'style');
    const template = templateOf('style', ['color']);
    set(element, template, null, 'red !important');
    expect(styleOf(element).getPropertyValue('color')).toBe('red');
    expect(styleOf(element).getPropertyPriority('color')).toBe('important');

    const before = element.getAttribute('style');
    set(element, template, 'color: blue', 'red !important');
    expect(element.getAttribute('style')).toBe(before);

    set(element, template, null, 'red');
    expect(styleOf(element).getPropertyPriority('color')).toBe('');
  });

  it('keeps the sources from the strongest in one array of the exact length, the values of the template only', () => {
    const element = document.createElement('div');
    const template = templateOf('class');
    const component = hostOf(element, 'class', 2, 0);
    const directive = hostOf(element, 'class', 1, 3);
    const later = hostOf(element, 'class', 1, 5);
    createStylingState(element, 'class');
    set(element, component, null);
    set(element, directive, null);
    set(element, later, null);
    set(element, template, 'a');
    expect(getStylingState(element, 'class')).toEqual([template, 0, ['a'], later, later.rank, directive, directive.rank, component, component.rank]);

    removeStylingSource(element, 'class', template);
    removeStylingSource(element, 'class', later);
    expect(getStylingState(element, 'class')).toEqual([directive, directive.rank, component, component.rank]);
  });
});

describe('the binding of the template kept by the element', () => {
  it('is kept alone without values, with them otherwise, once the attribute is marked', () => {
    const element = document.createElement('div');
    markStyling(element, 'class');
    markStyling(element, 'class');
    const record = getElementSources(element)!;
    expect(record.class).toBe(true);

    const statics = { name: 'class', statics: ['a', true], setter: () => undefined } as _RenderStyling;
    keepTemplateStyling(record, statics, undefined);
    expect(record.class).toBe(statics);
    expect(keptValues(statics)).toBeUndefined();

    const styling = templateOf('style');
    markStyling(element, 'style');
    keepTemplateStyling(record, styling, ['top: 1px']);
    expect(record.style).toEqual({ site: styling, values: ['top: 1px'] });
    const kept = record.style as TemplateStyling;
    keepTemplateStyling(record, styling, ['top: 2px']);
    expect(record.style).toBe(kept);
    expect(keptValues(kept)).toEqual(['top: 2px']);
  });

  it('is taken by the state, with the host runs of the attribute, ranked', () => {
    const element = document.createElement('div');
    const record = ensureElementSources(element);
    const styling = templateOf('class');
    const component = hostOf(element, 'class', 2, 0);
    const directive = hostOf(element, 'class', 1, 0);
    const other = hostOf(element, 'style', 1, 0);
    addHostRun(component);
    addHostRun(other);
    addHostRun(directive);
    record.class = true;
    keepTemplateStyling(record, styling, ['a']);
    expect(createStylingState(element, 'class')).toEqual([styling, 0, ['a'], directive, directive.rank, component, component.rank]);

    // A single run of the attribute, and a static binding
    const single = document.createElement('div');
    const singleRecord = ensureElementSources(single);
    const statics = { name: 'style', statics: ['top', '1px'], setter: () => undefined } as _RenderStyling;
    singleRecord.style = true;
    keepTemplateStyling(singleRecord, statics, undefined);
    const run = hostOf(single, 'style', 2, 0);
    addHostRun(run);
    expect(createStylingState(single, 'style')).toEqual([statics, 0, undefined, run, run.rank]);
    expect(createStylingState(single, 'class')).toEqual([]);
  });
});

describe('sharesNewKey', () => {
  it('tells a key another source has an opinion on, which the source had none on', () => {
    const element = document.createElement('div');
    const record = ensureElementSources(element);
    const styling = templateOf('class', ['on']);
    const run = hostOf(element, 'class', 1, 0, ['off']);
    run.values = [null, false];
    addHostRun(run);
    addHostRun(hostOf(element, 'style', 1, 0));
    record.class = true;
    keepTemplateStyling(record, styling, ['a', true]);

    // The template meets the run, the run meets the template
    expect(sharesNewKey(record, 'class', styling, null, null, ['off', true], null)).toBe(true);
    expect(sharesNewKey(record, 'class', styling, null, ['a', true], null, ['a', true, 'b', true])).toBe(false);
    expect(sharesNewKey(record, 'class', run, null, null, null, ['on', true])).toBe(true);
    expect(sharesNewKey(record, 'class', run, null, null, null, ['a', true])).toBe(true);
    expect(sharesNewKey(record, 'class', run, ['off', false], null, ['off', true], null)).toBe(false);
    expect(sharesNewKey(record, 'class', run, null, null, null, ['z', true])).toBe(false);

    // A single run, or none
    const single = document.createElement('div');
    const singleRecord = ensureElementSources(single);
    expect(sharesNewKey(singleRecord, 'style', run, null, null, null, ['top', '1px'])).toBe(false);
    const host = hostOf(single, 'style', 2, 0);
    host.values = ['top: 1px'];
    addHostRun(host);
    expect(sharesNewKey(singleRecord, 'style', styling, null, null, null, ['top', '2px'])).toBe(true);
  });

  it('tells a shorthand and one of its longhands of another source, whichever each has', () => {
    const element = document.createElement('div');
    const record = ensureElementSources(element);
    const styling = templateOf('style');
    const host = hostOf(element, 'style', 2, 0);
    host.values = ['margin-top: 1px'];
    addHostRun(host);

    expect(sharesNewKey(record, 'style', styling, null, null, ['margin', '2px'], null)).toBe(true);
    expect(sharesNewKey(record, 'style', styling, null, null, null, ['margin-left', '2px', 'padding', '1px'])).toBe(false);
    host.values = ['margin: 1px'];
    expect(sharesNewKey(record, 'style', styling, null, null, ['margin-top', '2px'], null)).toBe(true);
  });

  it('takes any two properties for sharing a longhand on the server, which has no document to tell it', () => {
    const element = document.createElement('div');
    const record = ensureElementSources(element);
    const host = hostOf(element, 'style', 2, 0);
    host.values = ['border-top: 0'];
    addHostRun(host);
    vi.stubGlobal('document', undefined);
    const shares = sharesNewKey(record, 'style', templateOf('style'), null, null, ['border-top-width', '2px'], null);
    vi.unstubAllGlobals();

    expect(shares).toBe(true);
  });
});

describe('applyDirectStyling', () => {
  it('writes only the keys whose value changes, the keys bound one by one winning over the string', () => {
    const element = document.createElement('div');
    element.className = 'a external';
    applyDirectStyling(element, 'class', null, ['a', true], ['b', true], ['a', true, 'c', true]);
    expect(element.className).toBe('a external c b');

    applyDirectStyling(element, 'class', ['b', true], ['a', true, 'c', true], ['a', false], ['c', true, 'd', true]);
    expect(element.className).toBe('external c d');

    applyDirectStyling(element, 'class', ['a', false], ['c', true, 'd', true], null, null);
    expect(element.className).toBe('external');
  });

  it('sets, changes and removes the properties', () => {
    const element = document.createElement('div');
    applyDirectStyling(element, 'style', null, null, ['width', '10px'], ['color', 'red']);
    applyDirectStyling(element, 'style', ['width', '10px'], ['color', 'red'], null, ['color', 'blue']);
    expect(styleOf(element).getPropertyValue('width')).toBe('');
    expect(styleOf(element).getPropertyValue('color')).toBe('blue');
  });

  it('adds and removes the parts through the text of the attribute, normalized as a DOMTokenList writes it, only when a part changes', () => {
    const element = document.createElement('div');
    element.setAttribute('part', '  tab\texternal ');
    applyDirectStyling(element, 'part', null, null, ['selected', true], ['tab', true]);
    expect(element.getAttribute('part')).toBe('tab external selected');

    const setAttribute = vi.spyOn(element, 'setAttribute');
    applyDirectStyling(element, 'part', ['selected', true], ['tab', true], ['selected', true], ['tab', true, 'other', false]);
    expect(setAttribute).not.toHaveBeenCalled();

    applyDirectStyling(element, 'part', ['selected', true], ['tab', true], ['selected', false], null);
    expect(element.getAttribute('part')).toBe('external');

    applyDirectStyling(element, 'part', null, null, null, ['missing', false]);
    expect(element.getAttribute('part')).toBe('external');
  });

  it('creates the part attribute an element does not hold', () => {
    const element = document.createElement('div');
    applyDirectStyling(element, 'part', null, null, ['on', true], null);
    expect(element.getAttribute('part')).toBe('on');
  });

  it('removes nothing the source had no opinion on, and nothing absent', () => {
    const element = document.createElement('div');
    element.className = 'x';
    styleOf(element).setProperty('top', '1px');
    applyDirectStyling(element, 'class', ['y', false], null, null, null);
    applyDirectStyling(element, 'style', null, null, null, null);
    applyDirectStyling(element, 'style', ['left', '1px'], null, null, null);
    expect(element.className).toBe('x');
    expect(styleOf(element).getPropertyValue('top')).toBe('1px');
  });
});

describe('a shorthand and its longhands on the same element', () => {
  /**
   * The four margins of an element, from the top.
   */
  const marginsOf = (element: Element) => ['top', 'right', 'bottom', 'left'].map(side => styleOf(element).getPropertyValue(`margin-${side}`));

  it('keeps the longhand bound alone when the string changes the shorthand, and the shorthand when the longhand goes', () => {
    const element = document.createElement('div');
    writeStylingAttribute(element, 'style', ['margin-top', '5px'], ['margin', '1px']);

    applyDirectStyling(element, 'style', ['margin-top', '5px'], ['margin', '1px'], ['margin-top', '5px'], ['margin', '2px']);
    expect(marginsOf(element)).toEqual(['5px', '2px', '2px', '2px']);
    applyDirectStyling(element, 'style', ['margin-top', '5px'], ['margin', '2px'], ['margin-top', '6px'], ['margin', '2px']);
    expect(marginsOf(element)).toEqual(['6px', '2px', '2px', '2px']);
    applyDirectStyling(element, 'style', ['margin-top', '6px'], ['margin', '2px'], null, ['margin', '2px']);
    expect(marginsOf(element)).toEqual(['2px', '2px', '2px', '2px']);
  });

  it('keeps the longhands when the shorthand goes, and every other one when the shorthand is written again', () => {
    const element = document.createElement('div');
    const keys = ['margin-left', '7px'];
    writeStylingAttribute(element, 'style', ['margin-top', '5px', ...keys], ['margin', '1px', 'color', 'red']);

    applyDirectStyling(element, 'style', ['margin-top', '5px', ...keys], ['margin', '1px', 'color', 'red'], keys, ['margin', '1px', 'color', 'red']);
    expect(marginsOf(element)).toEqual(['1px', '1px', '1px', '7px']);
    applyDirectStyling(element, 'style', keys, ['margin', '1px', 'color', 'red'], keys, ['color', 'red']);
    expect(marginsOf(element)).toEqual(['', '', '', '7px']);
    expect(styleOf(element).getPropertyValue('color')).toBe('red');
  });

  it('keeps a property with !important over the ones without it, as the text of a new element has it', () => {
    const element = document.createElement('div');
    const states: Array<[keys: string[] | null, string: string[], margins: string[]]> = [
      [['margin-top', '5px'], ['margin', '1px !important'], ['1px', '1px', '1px', '1px']],
      [['margin-top', '6px'], ['margin', '1px !important'], ['1px', '1px', '1px', '1px']],
      [['margin-top', '6px'], ['margin', '2px !important'], ['2px', '2px', '2px', '2px']],
      [null, ['margin', '2px !important'], ['2px', '2px', '2px', '2px']],
      [['margin-top', 'calc(1px + 1px)'], ['margin', '3px !important'], ['3px', '3px', '3px', '3px']],
      [['margin-top', '7px !important'], ['margin', '3px !important'], ['7px', '3px', '3px', '3px']],
      [['margin', '4px'], ['margin', '3px !important', 'margin-top', '8px'], ['4px', '4px', '4px', '4px']],
      [['margin-top', '7px'], ['margin', '3px'], ['7px', '3px', '3px', '3px']]
    ];
    let previous: (typeof states)[number] = [null, [], []];
    for (const state of states) {
      const [keys, string, margins] = state;
      applyDirectStyling(element, 'style', previous[0], previous[1], keys, string);
      expect(marginsOf(element)).toEqual(margins);

      const created = document.createElement('div');
      writeStylingAttribute(created, 'style', keys, string);
      expect(marginsOf(created)).toEqual(margins);
      previous = state;
    }
  });

  it('keeps a property with !important over the ones without it when both are set alone', () => {
    const element = document.createElement('div');
    writeStylingAttribute(element, 'style', ['margin-top', 'calc(1px + 1px)'], ['margin', 'calc(2px + 2px) !important']);
    expect(marginsOf(element)).toEqual(new Array(4).fill('calc(2px + 2px)'));
  });

  it('writes nothing more for the properties sharing no longhand', () => {
    const element = document.createElement('div');
    writeStylingAttribute(element, 'style', ['left', '1px', 'top', '1px'], null);
    const setProperty = vi.spyOn(element.style, 'setProperty');

    applyDirectStyling(element, 'style', ['left', '1px', 'top', '1px'], null, ['left', '2px', 'top', '1px'], null);
    expect(setProperty.mock.calls.map(([key]) => key)).toEqual(['left']);
  });

  it('asks the browser nothing about the custom properties, whose names have no end', () => {
    const element = document.createElement('div');
    const createElement = vi.spyOn(document, 'createElement');

    applyDirectStyling(element, 'style', null, null, null, ['--row-1', '1px', '--row-2', '2px']);
    expect(createElement).not.toHaveBeenCalled();
    createElement.mockRestore();
  });

  it.each(permutations(['template', 'directive', 'component']))('ends with the strongest source of each longhand, the sources applied in the order %s, %s, %s', (...order) => {
    const element = document.createElement('div');
    createStylingState(element, 'style');
    const sources: Record<string, [source: _RenderStyling | HostStylingRun, string: string | null, ...keys: unknown[]]> = {
      template: [templateOf('style', ['margin-top']), 'margin-left: 9px', '1px'],
      directive: [hostOf(element, 'style', 1, 0), 'margin: 2px'],
      component: [hostOf(element, 'style', 2, 0, ['margin-bottom']), null, '3px']
    };
    order.forEach(name => set(element, ...sources[name]));
    expect(marginsOf(element)).toEqual(['1px', '2px', '2px', '9px']);

    set(element, sources.directive[0], 'margin: 4px');
    expect(marginsOf(element)).toEqual(['1px', '4px', '4px', '9px']);
    set(element, sources.template[0], null, null);
    expect(marginsOf(element)).toEqual(['4px', '4px', '4px', '4px']);
    set(element, sources.directive[0], null);
    expect(marginsOf(element)).toEqual(['', '', '3px', '']);
  });

  it.each(permutations(['template', 'component']))('keeps a shorthand with !important of the component over the longhand of the template, the sources applied in the order %s, %s', (...order) => {
    const element = document.createElement('div');
    createStylingState(element, 'style');
    const template = templateOf('style', ['margin-top']);
    const component = hostOf(element, 'style', 2, 0);
    order.forEach(name => name === 'template' ? set(element, template, null, '1px') : set(element, component, 'margin: 2px !important'));
    expect(marginsOf(element)).toEqual(['2px', '2px', '2px', '2px']);

    set(element, template, null, '3px');
    expect(marginsOf(element)).toEqual(['2px', '2px', '2px', '2px']);
    set(element, component, 'margin: 4px');
    expect(marginsOf(element)).toEqual(['3px', '4px', '4px', '4px']);
  });

  it('writes the declarations from the weakest source on the server, which applies the template first', () => {
    const element = document.createElement('div');
    createStylingState(element, 'style');
    const component = hostOf(element, 'style', 2, 0);
    const properties = new Map<string, string>();
    vi.spyOn(element, 'style', 'get').mockReturnValue({
      getPropertyValue: (key: string) => properties.get(key) ?? '',
      getPropertyPriority: () => '',
      setProperty: (key: string, value: string) => void properties.set(key, value),
      removeProperty: (key: string) => void properties.delete(key)
    } as unknown as CSSStyleDeclaration);
    vi.stubGlobal('document', undefined);

    set(element, templateOf('style', ['margin-top']), 'color: red; --gap: 1px', '1px');
    set(element, component, 'top: 0; margin: 2px');
    vi.unstubAllGlobals();

    expect(Array.from(properties)).toEqual([['--gap', '1px'], ['top', '0'], ['margin', '2px'], ['color', 'red'], ['margin-top', '1px']]);
  });
});

describe('writeStylingAttribute', () => {
  it('writes and changes the style of a form with a field named style, which the browser gives in place of it', () => {
    const form = document.createElement('form');
    // happy-dom keeps the style of the form
    Object.defineProperty(form, 'style', { configurable: true, value: document.createElement('select') });

    writeStylingAttribute(form, 'style', ['gap', '4px'], ['color', 'red']);
    expect(form.getAttribute('style')).toBe('color: red; gap: 4px;');
    applyDirectStyling(form, 'style', ['gap', '4px'], ['color', 'red'], ['gap', '12px'], null);
    expect(form.getAttribute('style')).toBe('gap: 12px;');
  });

  it('writes the whole attribute of the resolved opinions', () => {
    const element = document.createElement('div');
    writeStylingAttribute(element, 'class', ['b', true, 'a', false], ['a', true, 'c', true]);
    expect(element.getAttribute('class')).toBe('c b');

    writeStylingAttribute(element, 'style', ['width', '1px'], ['color', 'red !important', 'width', '2px']);
    expect(element.getAttribute('style')).toBe('color: red !important; width: 1px;');

    writeStylingAttribute(element, 'part', ['selected', true], ['tab', true]);
    expect(element.getAttribute('part')).toBe('tab selected');
  });

  it('sets alone a value holding a semicolon, which adds no declaration to the attribute', () => {
    const element = document.createElement('div');
    writeStylingAttribute(element, 'style', ['color', 'red; position: fixed', 'background-image', 'url("a;b")', 'width', '1px'], null);

    expect(element.style.getPropertyValue('position')).toBe('');
    expect(element.style.getPropertyValue('width')).toBe('1px');
    expect(element.style.getPropertyValue('background-image')).toBe('url("a;b")');
  });

  it('sets alone a value leaving a quote, a bracket or a comment open, which takes no declaration after it', () => {
    const element = document.createElement('div');
    const values = ['"Open Sans', "'abc", 'calc(10px', 'a[b', 'a{b', 'a /* b', 'a\\'];
    const setProperty = vi.spyOn(element.style, 'setProperty');
    writeStylingAttribute(element, 'style', ['color', 'red', ...values.flatMap((value, i) => [`--k${i}`, value]), 'width', '1px'], null);

    // The declarations after the first one are set alone too, in order
    expect(setProperty.mock.calls.map(([key, value]) => [key, value])).toEqual([...values.map((value, i) => [`--k${i}`, value]), ['width', '1px']]);
    expect(element.style.getPropertyValue('color')).toBe('red');
    expect(element.style.getPropertyValue('width')).toBe('1px');
  });

  it('keeps a longhand written after its shorthand, whose value is set alone', () => {
    const element = document.createElement('div');
    writeStylingAttribute(element, 'style', ['margin-top', '5px'], ['margin', 'calc(1px + 1px)']);

    expect(element.style.getPropertyValue('margin-top')).toBe('5px');
    expect(element.style.getPropertyValue('margin-left')).toBe('calc(1px + 1px)');
  });

  it('gives a key bound alone its place after the string, which holds its shorthand after it, or its longhand', () => {
    const [longhand, shorthand] = [document.createElement('div'), document.createElement('div')];
    writeStylingAttribute(longhand, 'style', ['margin-top', '5px'], ['margin-top', '1px', 'margin', '2px']);
    writeStylingAttribute(shorthand, 'style', ['margin', '5px'], ['margin', '1px', 'margin-top', '2px']);

    expect(longhand.style.margin).toBe('5px 2px 2px');
    expect(shorthand.style.margin).toBe('5px');
  });

  it('writes nothing without opinions present', () => {
    const element = document.createElement('div');
    writeStylingAttribute(element, 'class', ['a', false], null);
    expect(element.hasAttribute('class')).toBe(false);
  });
});

describe('resolveOpinion', () => {
  it('finds a key at the even indices only, a value equal to a key being no key', () => {
    expect(resolveOpinion(['transition-property', 'color'], null, 'color')).toBeUndefined();
    expect(resolveOpinion(null, ['color', 'red'], 'color')).toBe('red');
    expect(resolveOpinion(['color', 'blue'], ['color', 'red'], 'color')).toBe('blue');
  });
});
