// @vitest-environment happy-dom
import type { CustomElement } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
import { describe, expect, it, vi } from 'vitest';
import { writeStory } from './source.utils';

const Card = class { } as unknown as Constructor<CustomElement>;

vi.stubGlobal('customElements', { getName: () => 'ui-card' });

describe('writeStory()', () => {
  it('writes the tag of the component with its args as inputs, without the listeners', () => {
    expect(writeStory(Card, {})).toBe('<ui-card />');
    expect(writeStory(Card, { label: 'Pears', value: 2, open: false, none: null, other: undefined, closed: () => {} })).toBe('<ui-card label="Pears" value="{2}" open="{false}" none="{null}" />');
  });

  it('writes a text a template would read otherwise as an expression', () => {
    expect(writeStory(Card, { label: 'It\'s "{1}"\n' })).toBe('<ui-card label="{\'It\\\'s "{1}"\\n\'}" />');
  });

  it('writes objects, arrays and dates', () => {
    expect(writeStory(Card, { items: [{ id: 1, 'a-b': 'x' }, {}], day: new Date(0), id: 7n })).toBe([
      '<ui-card',
      '  items="{[{ id: 1, \'a-b\': \'x\' }, {}]}"',
      '  day="{new Date(\'1970-01-01T00:00:00.000Z\')}"',
      '  id="{7}"',
      '/>'
    ].join('\n'));
  });
});
