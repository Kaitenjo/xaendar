import { CSS_UNITS, readStyleValue, stylePriority, styleValue, toCssPropertyName } from '@xaendar/internals';
import type { ElementStyles } from '../../types/element-styles.type';

/**
 * Matches the name of a style property and its unit, if any, as `style.name` does in a template: `width` and `px` in
 * `width.px`, `backgroundColor` in `backgroundColor`, `-webkit-line-clamp` in `-webkit-line-clamp`.
 */
const STYLE_KEY_RE = /^(-?[a-zA-Z][a-zA-Z-]*)(?:\.([a-z]+|%))?$/;

/**
 * Gives the `style` string of the properties `@@style` binds (see `ElementStyles`): one declaration per property set,
 * its value followed by its unit, if any, and the unit by the `!important` the value ends with. A property whose name
 * or value holds a `;` outside parentheses and quotes, which would end the declaration and write other properties, is
 * left out, as the browser leaves out an invalid value, and so is a property with a unit and nothing to measure (no
 * value before its `!important`, a number that is not finite).
 *
 * @param styles - The properties.
 * @returns The string, `undefined` for `null` and `undefined`, which give no property.
 * @throws If a name is not a style property, in kebab-case or in camelCase, followed by a unit of CSS if any, nor a
 *   custom property.
 */
export function toStyleString(styles: ElementStyles): string | undefined {
  if (!styles) {
    return undefined;
  }

  const keys = Object.keys(styles);
  const declarations = new Array<string>();
  for (let i = 0; i < keys.length; i++) {
    const value = styles[keys[i]];
    if (value !== null && value !== undefined && value !== '') {
      const declaration = toDeclaration(keys[i], value);
      if (declaration) {
        declarations.push(declaration);
      }
    }
  }

  return declarations.join('; ');
}

/**
 * Gives the declaration of a style property.
 *
 * @param key - The name of the property, followed by its unit, if any.
 * @param value - The value, not empty.
 * @returns The declaration, its value read back without its comments, `undefined` when the name or the value would not
 *   stay that one declaration (see `readStyleValue`: ended by a `;`, or leaving open what takes in the declarations
 *   joined after it), or when a unit has nothing to measure.
 * @throws If the key is not a style property, followed by a unit of CSS if any, nor a custom property.
 */
function toDeclaration(key: string, value: string | number): string | undefined {
  let name = key;
  let written = `${value}`;
  // A custom property is set as it is written, without unit
  if (!key.startsWith('--')) {
    const match = STYLE_KEY_RE.exec(key);
    if (!match) {
      throw new Error(`@@style: "${key}" names no style property: write it in kebab-case or in camelCase, followed by its unit if any, e.g. 'width.px', or a custom property, e.g. '--accent'`);
    }

    const [, property, unit] = match;
    if (unit && !CSS_UNITS.has(unit)) {
      throw new Error(`@@style: "${key}" sets ${property} in "${unit}", which is not a unit of CSS: write one of them, e.g. px, rem, %, vh`);
    }

    name = toCssPropertyName(property);
    if (unit) {
      const amount = styleValue(written).trim();
      // Nothing to measure: `px` alone, or `NaNpx`, would be an opinion on the property, which the browser then ignores
      if (!amount || (typeof value === 'number' && !Number.isFinite(value))) {
        return undefined;
      }

      // The unit follows the amount, and the priority the unit: `10 !important` in `px` is `10px !important`
      written = `${amount}${unit}${stylePriority(written) && ' !important'}`;
    }
  }

  // Read back as the declarations joined after it read it, without its comments
  const read = readStyleValue(name, written);
  return read === undefined ? undefined : `${name}: ${read}`;
}
