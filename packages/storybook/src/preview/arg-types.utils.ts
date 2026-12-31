import type { ComponentDescription, ComponentInputDescription } from '@xaendar/cli/project';
import type { CustomElement } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
import type { InputType, StrictArgTypes } from 'storybook/internal/types';
import descriptions from 'virtual:xaendar-component-descriptions';

/**
 * The types Storybook gives a control by itself, by the kind of an input: any other one is edited as an object.
 */
const SIMPLE_KINDS = new Set(['boolean', 'number', 'string', 'function']);

/**
 * The type whose values Storybook takes from the address of the page as they are, while it would leave out the ones another type
 * does not allow, or turn them into an object. Without values, since it refuses the ones an empty list does not hold.
 */
const ANY_TYPE = { name: 'enum' };

/**
 * How many values Storybook shows side by side: more are a list to open.
 */
const MAX_RADIOS = 5;

/**
 * Gives Storybook everything a component has, grouped as its reference shows it: the inputs, with a control, then the
 * events, the slots, the parts, the custom properties of CSS and the methods, only shown.
 *
 * @param component - The class of the component.
 * @returns The arg types, `null` for a class the sources do not describe.
 */
export function extractArgTypes(component: Constructor<CustomElement>): StrictArgTypes | null {
  const description = describe(component);
  if (!description) {
    return null;
  }

  const { inputs, events = [], slots = [], cssParts = [], cssProperties = [], methods } = description;
  const argTypes: Record<string, InputType> = {};
  // Something shown has no arg: its key keeps a slot named as an input apart from it
  const show = (category: string, { name, description, deprecated }: { name: string, description?: string, deprecated?: string | true }, summary?: string, value?: string): void => {
    argTypes[`${category}:${name}`] = {
      name: name || 'default',
      description: writeDescription(description, deprecated),
      control: false,
      table: toTable(category, summary, value)
    };
  };
  for (const input of inputs) {
    const { name, type, default: value, description, deprecated, required, options, kind } = input;
    argTypes[name] = {
      name,
      description: writeDescription(description, deprecated),
      type: { ...toStorybookType(input), required: required === true } as InputType['type'],
      ...(kind === 'date' && { control: { type: 'date' } }),
      ...(options && { options, control: { type: options.length <= MAX_RADIOS ? 'radio' : 'select' } }),
      table: toTable('inputs', type, value)
    };
  }

  for (const { name, type, description, deprecated } of events) {
    argTypes[name] = { name, description: writeDescription(description, deprecated), control: false, table: toTable('events', type?.text) };
  }

  for (const slot of slots) {
    show('slots', slot);
  }

  for (const part of cssParts) {
    show('CSS parts', part);
  }

  for (const property of cssProperties) {
    show('CSS custom properties', property, property.syntax, property.default);
  }

  for (const method of methods) {
    show('methods', method, `(${method.parameters?.map(({ name, type, optional }) => `${name}${optional ? '?' : ''}: ${type?.text}`).join(', ') ?? ''}) => ${method.return.type.text}`);
  }

  return argTypes as StrictArgTypes;
}

/**
 * Gives Storybook the text of the JSDoc of a component.
 *
 * @param component - The class of the component.
 * @returns The text, in Markdown.
 */
export function extractComponentDescription(component: Constructor<CustomElement>): string {
  const description = describe(component);
  return writeDescription(description?.description, description?.deprecated) ?? '';
}

/**
 * Finds what describes a component.
 *
 * @param component - Its class, or anything else a file of stories gives as its component.
 * @returns The description, `undefined` when the sources have none.
 */
function describe(component: Constructor<CustomElement>): ComponentDescription | undefined {
  const selector = typeof component === 'function' && customElements.getName(component);
  return selector ? descriptions[selector] : undefined;
}

/**
 * Tells Storybook the type of an input, which it reads its value in the address with, and picks its control from when nothing
 * else says it. What is always text is told so: the address gives back as numbers the texts made of digits.
 *
 * @param input - The input.
 * @returns The type.
 */
function toStorybookType({ kind, elementKind, options }: ComponentInputDescription): { name: string, value?: unknown } {
  if (options) {
    return options.every(option => typeof option === 'string') ? { name: 'string' } : { name: 'enum', value: options };
  }

  if (kind === 'array') {
    return { name: 'array', value: elementKind ? { name: elementKind } : ANY_TYPE };
  }

  if (kind === 'date') {
    return ANY_TYPE;
  }

  return SIMPLE_KINDS.has(kind) ? { name: kind } : { name: 'object', value: {} };
}

/**
 * Writes what the row of something tells in the table of the reference.
 *
 * @param category - The group of the row.
 * @param type - Its type, as the source writes it.
 * @param value - Its default value.
 * @returns The row.
 */
function toTable(category: string, type?: string, value?: string): InputType['table'] {
  return { category, ...(type !== undefined && { type: { summary: type } }), ...(value !== undefined && { defaultValue: { summary: value } }) };
}

/**
 * Writes the text of the row of something, telling it is deprecated first.
 *
 * @param description - The text of its JSDoc.
 * @param deprecated - Whether it is deprecated: the reason, when the JSDoc gives one.
 * @returns The text, in Markdown.
 */
function writeDescription(description: string | undefined, deprecated: string | true | undefined): string | undefined {
  if (!deprecated) {
    return description;
  }

  const notice = `**Deprecated.**${deprecated === true ? '' : ` ${deprecated}`}`;
  return description ? `${notice} ${description}` : notice;
}
