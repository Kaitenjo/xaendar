import { stylePriority, styleValue } from '@xaendar/internals';
import { inlineStyleOf } from '@xaendar/internals/dom';
import type { StyleProperties } from '../../types/styling/style-properties.type';
import type { StylingOpinions } from '../../types/styling/styling-opinions.type';
import { HYDRATION } from '../hydration-flag/hydration-flag.util';
import { SERVER } from '../server-flag/server-flag.util';
import { staleKeys } from '../stale-keys/stale-keys.util';

/**
 * The longhands each property bound so far writes, by its name (see {@link longhandsOf}).
 */
const longhands = new Map<string, readonly string[]>();

/**
 * What writes the properties of `style`, given by the bindings of the templates writing one (see
 * `_RenderStyling.properties`) and installed by the other sources (see `enableStyleProperties`).
 */
export const _STYLE_PROPERTIES: StyleProperties = { write: writeProperty, settle: settleProperties, overlaps: overlapsProperty };

/**
 * Gives what `staleKeys` holds for a property: the longhands it writes, as the inline style of an element lists them.
 *
 * @param key - The property.
 * @returns The names, after `style`.
 */
export function stalePropertyNames(key: string): string[] {
  const names = longhandsOf(key);
  return (names.length ? names : [key]).map(name => `style ${name}`);
}

/**
 * Writes a property of an element, with its priority, only when the element does not hold the value already, or removes
 * it without reading it first: only one with a value before the change comes here without one.
 *
 * @param element - The element.
 * @param key - The property.
 * @param value - The value, anything else than a string to remove the property.
 */
function writeProperty(element: Element, key: string, value: string | boolean | undefined): void {
  const style = inlineStyleOf(element);
  if (typeof value !== 'string') {
    style.removeProperty(key);
    return;
  }

  const stale = HYDRATION && staleKeys.get(element);
  if (stale) {
    stalePropertyNames(key).forEach(name => stale.delete(name));
  }

  const text = styleValue(value);
  const priority = stylePriority(value);
  if (style.getPropertyValue(key) !== text || style.getPropertyPriority(key) !== priority) {
    style.setProperty(key, text, priority);
  }
}

/**
 * Writes again the properties that a change of others of the same element wrote over or removed: a shorthand writes all
 * of its longhands (`margin` the four sides), and removing a longhand takes its side from the shorthand. The style is
 * then the one of a new element, where the properties are written from the weakest opinion to the strongest, those with
 * `!important` over all the others, as CSS reads them in a text (`margin: 1px !important; margin-top: 5px`).
 *
 * On the server, which knows no longhand and applies the template first, though the strongest, each property is moved
 * after the weaker ones: the browser reads the text of the declarations in order.
 *
 * @param element - The element.
 * @param changed - The properties written or removed.
 * @param lists - The opinions of the sources, from the weakest.
 * @param resolve - Gives the value of a property by the opinions of all of them.
 */
function settleProperties(element: Element, changed: readonly string[], lists: ReadonlyArray<StylingOpinions | null>, resolve: (key: string) => string | boolean | undefined): void {
  // What the properties read next must be written over: the ones removed, then the weaker ones written so far
  const written = changed.filter(key => resolve(key) === undefined);
  const keys = new Array<string>();
  const important = new Array<string>();
  for (let i = 0; i < lists.length; i++) {
    const list = lists[i];
    for (let j = 0; list && j < list.length; j += 2) {
      const key = list[j] as string;
      (isImportant(list[j + 1]) && isImportant(resolve(key)) ? important : keys).push(key);
    }
  }

  for (const key of keys.concat(important)) {
    if (overlapsProperty(key, written, 1)) {
      if (!knowsLonghands()) {
        inlineStyleOf(element).removeProperty(key);
      }

      writeProperty(element, key, resolve(key));
      written.push(key);
    } else if (changed.includes(key)) {
      written.push(key);
    }
  }
}

/**
 * Tells whether the value of a property ends with `!important`.
 *
 * @param value - The value, `undefined` or `false` for none.
 * @returns `true` when it does.
 */
function isImportant(value: string | boolean | undefined): boolean {
  return typeof value === 'string' && stylePriority(value) !== '';
}

/**
 * Tells whether the runtime can ask the DOM what a property writes (see {@link longhandsOf}): the one of the server
 * cannot tell.
 *
 * @returns `true` in a browser.
 */
function knowsLonghands(): boolean {
  return !SERVER || typeof document !== 'undefined';
}

/**
 * Tells whether a property writes a longhand that another one of a list writes too.
 *
 * @param key - The property.
 * @param list - The list, holding the other properties.
 * @param step - The distance between two properties of the list: 2, the default, when their values follow them, as in
 *   the opinions.
 * @returns `true` when it does: a property does not overlap itself.
 */
function overlapsProperty(key: string, list: ReadonlyArray<string | boolean> | null, step = 2): boolean {
  const names = longhandsOf(key);
  if (list && names.length) {
    for (let i = 0; i < list.length; i += step) {
      if (list[i] !== key && longhandsOf(list[i] as string).some(name => names.includes(name))) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Gives the longhands a property writes, as the browser expands it: the four sides for `margin`, itself for
 * `margin-top`. On the server, where nothing tells them, every property gives the same one, since any two may share it.
 *
 * @param key - The property.
 * @returns The names of the longhands: none for a custom property, which no other one writes and whose names, any
 *   number of them, are not kept, nor for a name the browser does not know.
 */
function longhandsOf(key: string): readonly string[] {
  if (key.startsWith('--')) {
    return [];
  }

  if (!knowsLonghands()) {
    return [''];
  }

  let names = longhands.get(key);
  if (!names) {
    const { style } = document.createElement('i');
    // The one value every property takes
    style.setProperty(key, 'inherit');
    names = Array.from(style);
    longhands.set(key, names);
  }

  return names;
}
