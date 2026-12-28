import type { CustomElement } from '@xaendar/core';
import type { Constructor } from '@xaendar/types';
import type { Args } from 'storybook/internal/types';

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
  const attributes = Object.entries(args)
    .filter(([, value]) => value !== undefined && typeof value !== 'function')
    .map(([name, value]) => typeof value === 'string' && !/["{}@&<]/.test(value) ? `${name}="${value}"` : `${name}="{${writeValue(value)}}"`);
  const line = [`<${selector}`, ...attributes].join(' ');
  return line.length > 80 ? `<${selector}\n  ${attributes.join('\n  ')}\n/>` : `${line} />`;
}

/**
 * Writes a value as an expression of a template, with single quotes: the attribute holding it has the double ones.
 *
 * @param value - The value.
 * @returns The expression.
 */
function writeValue(value: unknown): string {
  if (typeof value === 'string') {
    return `'${JSON.stringify(value).slice(1, -1).replaceAll('\\"', '"').replaceAll('\'', '\\\'')}'`;
  }

  if (Array.isArray(value)) {
    return `[${value.map(writeValue).join(', ')}]`;
  }

  if (value instanceof Date) {
    return `new Date('${value.toISOString()}')`;
  }

  if (typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype) {
    const entries = Object.entries(value).map(([key, item]) => `${/^[A-Za-z_$][\w$]*$/.test(key) ? key : writeValue(key)}: ${writeValue(item)}`);
    return entries.length ? `{ ${entries.join(', ')} }` : '{}';
  }

  return String(value);
}
