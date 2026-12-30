// @vitest-environment happy-dom
import { compile, type ContextCache } from '@xaendar/compiler';
import type { ComponentDescription } from '@xaendar/cli/project';
import type { CustomElement } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
import { describe, expect, it, vi } from 'vitest';
import { writeStory } from './source.utils';

const Card = class { } as unknown as Constructor<CustomElement>;

vi.mock('virtual:xaendar-component-descriptions', () => ({
  default: {
    'ui-card': { name: 'Card', inputs: [{ name: 'day', kind: 'date' }, { name: 'size', kind: 'number' }], methods: [] }
  } satisfies Record<string, ComponentDescription>
}));
vi.stubGlobal('customElements', { getName: () => 'ui-card' });

/**
 * A row of a tree, which knows the one holding it.
 */
type Row = { parent?: Row; children: Row[] };

describe('writeStory()', () => {
  it('writes the tag of the component with its args as inputs, without the listeners', () => {
    expect(writeStory(Card, {})).toBe('<ui-card />');
    expect(writeStory(Card, { label: 'Pears', value: 2, open: false, none: null, other: undefined, closed: () => {} })).toBe('<ui-card label="Pears" value="{2}" open="{false}" none="{null}" />');
  });

  it('writes a text a template would read otherwise as an expression', () => {
    expect(writeStory(Card, { label: 'It\'s "{1}"\n' })).toBe('<ui-card label="{\'It\\\'s "{1}"\\n\'}" />');
  });

  it('writes objects and arrays', () => {
    const row = { id: 1 };

    expect(writeStory(Card, { items: [{ id: 1, 'a-b': 'x' }, {}, undefined], rows: [row, row] })).toBe([
      '<ui-card',
      '  items="{[{ id: 1, \'a-b\': \'x\' }, {}, undefined]}"',
      '  rows="{[{ id: 1 }, { id: 1 }]}"',
      '/>'
    ].join('\n'));
  });

  it('writes a value no template can write as a variable', () => {
    const root: Row = { children: [] };
    root.children.push({ parent: root, children: [] });

    for (const value of [new Date(0), new Set(['a']), new Map(), root, new (class Point { })(), 7n, Symbol('a'), NaN, [new Date(0)], { format: () => '' }]) {
      expect(writeStory(Card, { value })).toBe('<ui-card value="{value}" />');
    }

    expect(writeStory(Card, { 'first-day': new Date(0) })).toBe('<ui-card first-day="{firstDay}" />');
  });

  it('writes the milliseconds the control of a date gives as a variable', () => {
    expect(writeStory(Card, { day: 5, size: 5 })).toBe('<ui-card day="{day}" size="{5}" />');
  });

  it('writes what the compiler accepts', async () => {
    const code = writeStory(Card, { label: 'It\'s "{1}"\n', none: null, items: [{ id: -1.5, 'a-b': 'x' }, {}, undefined], day: new Date(0), 'a-set': new Set() });

    // On an element of HTML, which the compiler needs no source of
    await expect(compile(code.replace('ui-card', 'p'), { signals: [], cache: {} as ContextCache })).resolves.toContain('name: \'items\'');
  });
});
