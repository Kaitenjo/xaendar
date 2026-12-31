// @vitest-environment happy-dom
import type { ComponentDescription } from '@xaendar/cli/project';
import type { CustomElement } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
import { describe, expect, it, vi } from 'vitest';
import { extractArgTypes, extractComponentDescription } from './arg-types.utils';

vi.mock('virtual:xaendar-component-descriptions', () => ({
  default: {
    'ui-card': {
      name: 'Card',
      description: 'A card.',
      deprecated: 'Use the panel.',
      inputs: [
        { name: 'label', type: 'string', kind: 'string', description: 'The label.', required: true },
        { name: 'size', type: '\'s\' | \'l\'', kind: 'enum', options: ['s', 'l'], default: '\'s\'', deprecated: true },
        { name: 'day', type: 'Date', kind: 'date' },
        { name: 'row', kind: 'object' },
        { name: 'items', kind: 'array' },
        { name: 'codes', kind: 'array', texts: ['string'] },
        { name: 'people', kind: 'array', texts: [{ id: 'string', address: { zip: 'string' } }] },
        { name: 'wrap', kind: 'enum', options: ['auto', true, false] },
        { name: 'column', kind: 'enum', options: ['1', '2', '3', '4', '5', '6'] }
      ],
      events: [{ name: 'closed', type: { text: 'CustomEvent<void>' }, description: 'On close.' }, { name: 'exposed' }],
      slots: [{ name: '' }, { name: 'label' }],
      cssParts: [{ name: 'title', description: 'The title.' }],
      cssProperties: [{ name: '--card-color', syntax: '<color>', default: 'red' }],
      methods: [
        { kind: 'method', name: 'open', parameters: [{ name: 'at', type: { text: 'number' } }, { name: 'by', type: { text: 'string' }, optional: true }], return: { type: { text: 'boolean' } } },
        { kind: 'method', name: 'close', return: { type: { text: 'void' } } }
      ]
    },
    'ui-empty': { name: 'Empty', inputs: [], methods: [] }
  } satisfies Record<string, ComponentDescription>
}));

/**
 * Defines a component.
 *
 * @param selector - Its selector.
 * @returns Its class.
 */
function define(selector: string): Constructor<CustomElement> {
  const component = class extends HTMLElement { };
  customElements.define(selector, component);
  return component as unknown as Constructor<CustomElement>;
}

const Card = define('ui-card');
const Empty = define('ui-empty');
const Unknown = define('ui-unknown');

describe('extractArgTypes()', () => {
  it('gives every input the type its control comes from', () => {
    expect(extractArgTypes(Card)).toMatchObject({
      label: { name: 'label', description: 'The label.', type: { name: 'string', required: true }, table: { category: 'inputs', type: { summary: 'string' } } },
      size: { type: { name: 'string', required: false }, options: ['s', 'l'], control: { type: 'radio' }, description: '**Deprecated.**', table: { defaultValue: { summary: '\'s\'' } } },
      day: { type: { name: 'enum', required: false }, control: { type: 'date' } },
      row: { type: { name: 'enum', required: false }, control: { type: 'object' }, table: { category: 'inputs' } },
      items: { type: { name: 'enum', required: false }, control: { type: 'object' } },
      wrap: { type: { name: 'enum', value: ['auto', true, false], required: false }, options: ['auto', true, false], control: { type: 'radio' } },
      column: { options: ['1', '2', '3', '4', '5', '6'], control: { type: 'select' } }
    });
  });

  it('tells what is always text, whose digits Storybook would read in the address as numbers', () => {
    const { codes, column, people } = extractArgTypes(Card)!;

    expect(codes!.type).toEqual({ name: 'array', value: { name: 'string' }, required: false });
    expect(column!.type).toEqual({ name: 'string', required: false });
    expect(people!.type).toEqual({
      name: 'array',
      value: { name: 'object', value: { id: { name: 'string' }, address: { name: 'object', value: { zip: { name: 'string' } } } } },
      required: false
    });
    expect([codes!.control, people!.control]).toEqual(Array(2).fill({ type: 'object' }));
  });

  it('leaves any other input its value, as Storybook refuses the ones an enum does not list', () => {
    const { day, row, items } = extractArgTypes(Card)!;
    for (const { type } of [day!, row!, items!]) {
      expect(type).not.toHaveProperty('value');
    }
  });

  it('shows the rest of the component, a slot apart from the input of the same name', () => {
    expect(extractArgTypes(Card)).toMatchObject({
      closed: { control: false, description: 'On close.', table: { category: 'events', type: { summary: 'CustomEvent<void>' } } },
      exposed: { control: false, table: { category: 'events' } },
      'slots:': { name: 'default', control: false },
      'slots:label': { name: 'label', table: { category: 'slots' } },
      'CSS parts:title': { name: 'title', description: 'The title.' },
      'CSS custom properties:--card-color': { table: { type: { summary: '<color>' }, defaultValue: { summary: 'red' } } },
      'methods:open': { table: { type: { summary: '(at: number, by?: string) => boolean' } } },
      'methods:close': { table: { type: { summary: '() => void' } } }
    });
  });

  it('gives nothing for a component with nothing, or one the sources do not describe', () => {
    expect(extractArgTypes(Empty)).toEqual({});
    expect(extractArgTypes(Unknown)).toBeNull();
    expect(extractArgTypes('ui-card' as never)).toBeNull();
  });
});

describe('extractComponentDescription()', () => {
  it('gives the text of the component, telling it is deprecated', () => {
    expect(extractComponentDescription(Card)).toBe('**Deprecated.** Use the panel. A card.');
    expect(extractComponentDescription(Empty)).toBe('');
    expect(extractComponentDescription(Unknown)).toBe('');
  });
});
