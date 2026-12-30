import type { CustomElement } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
import type { Args } from 'storybook/internal/types';
import descriptions from 'virtual:xaendar-component-descriptions';

/**
 * Writes the tag a template shows a component with, its args as the inputs it binds. The listeners are left out: they are
 * the ones of the story.
 *
 * @param component - The class of the component.
 * @param args - The args of the story.
 * @returns The tag, an attribute per line when it is long.
 */
export function writeStory(component: Constructor<CustomElement>, args: Args): string {
  const selector = customElements.getName(component)!;
  const { inputs = [] } = descriptions[selector] ?? {};
  const dates = new Set(inputs.filter(({ kind }) => kind === 'date').map(({ name }) => name));
  const attributes = Object.entries(args)
    .filter(([, value]) => value !== undefined && typeof value !== 'function')
    .map(([name, value]) => {
      if (typeof value === 'string' && !/["{}@&<]/.test(value)) {
        return `${name}="${value}"`;
      }

      // The control of a date gives its milliseconds, which the component is given as a date
      return `${name}="{${typeof value === 'number' && dates.has(name) ? toVariable(name) : writeExpression(name, value)}}"`;
    });
  const line = [`<${selector}`, ...attributes].join(' ');
  return line.length > 80 ? `<${selector}\n  ${attributes.join('\n  ')}\n/>` : `${line} />`;
}

/**
 * Writes the expression an input is bound to: its value or, for one no template can write, the variable the component
 * showing this one would hold it in.
 *
 * @param name - The name of the input.
 * @param value - Its value.
 * @returns The expression.
 */
function writeExpression(name: string, value: unknown): string {
  try {
    return writeValue(value, []);
  } catch {
    return toVariable(name);
  }
}

/**
 * Names the variable holding the value of an input.
 *
 * @param name - The name of the input, which an alias may write with dashes.
 * @returns The name of the variable.
 */
function toVariable(name: string): string {
  return name.replace(/[^\w$]+(\w)/g, (_, letter: string) => letter.toUpperCase());
}

/**
 * Writes a value as an expression of a template, with single quotes: the attribute holding it has the double ones.
 *
 * @param value - The value.
 * @param holders - The arrays and the objects it is within.
 * @returns The expression.
 * @throws For a value no template can write: a date, a `Set`, an instance of a class, an object leading back to itself.
 */
function writeValue(value: unknown, holders: readonly unknown[]): string {
  if (typeof value === 'string') {
    return `'${JSON.stringify(value).slice(1, -1).replaceAll('\\"', '"').replaceAll('\'', '\\\'')}'`;
  }

  if (value === null || value === undefined || typeof value === 'boolean' || Number.isFinite(value)) {
    return String(value);
  }

  const inner = [...holders, value];
  if (!holders.includes(value)) {
    if (Array.isArray(value)) {
      return `[${value.map(item => writeValue(item, inner)).join(', ')}]`;
    }

    if (Object.getPrototypeOf(value) === Object.prototype) {
      const entries = Object.entries(value).map(([key, item]) => `${/^[A-Za-z_$][\w$]*$/.test(key) ? key : writeValue(key, inner)}: ${writeValue(item, inner)}`);
      return entries.length ? `{ ${entries.join(', ')} }` : '{}';
    }
  }

  throw new TypeError('A template cannot write this value');
}
