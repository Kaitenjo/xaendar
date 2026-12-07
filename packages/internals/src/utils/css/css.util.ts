/**
 * The units a style binding can follow its property with (`style.width.px`, `@HostAttribute('style.width.px')`): the
 * lengths, the angles, the times, the frequencies, the resolutions and the flex fraction of CSS, and `%`.
 */
export const CSS_UNITS: ReadonlySet<string> = new Set([
  '%',
  'cap', 'ch', 'em', 'ex', 'ic', 'lh', 'rcap', 'rch', 'rem', 'rex', 'ric', 'rlh',
  'vb', 'vh', 'vi', 'vw', 'vmin', 'vmax',
  'dvb', 'dvh', 'dvi', 'dvw', 'dvmin', 'dvmax',
  'lvb', 'lvh', 'lvi', 'lvw', 'lvmin', 'lvmax',
  'svb', 'svh', 'svi', 'svw', 'svmin', 'svmax',
  'cqb', 'cqh', 'cqi', 'cqw', 'cqmin', 'cqmax',
  'cm', 'mm', 'q', 'in', 'pc', 'pt', 'px',
  'deg', 'grad', 'rad', 'turn',
  's', 'ms',
  'hz', 'khz',
  'dpi', 'dpcm', 'dppx', 'x',
  'fr'
]);

/**
 * Matches the vendor prefix of a camelCase name as the DOM writes it, starting lowercase (`webkitLineClamp`), or with
 * the uppercase letter of `Webkit`, `Moz`, which the conversion already turns into a leading hyphen.
 */
const CAMEL_CASE_VENDOR_PREFIX = /^(?:webkit|moz|ms)[A-Z]/;

/**
 * Converts the name of a style property to the one CSS uses: a property written in camelCase becomes kebab-case
 * (`fontSize` → `font-size`), its vendor prefix starting with a hyphen however it is written (`WebkitTransform`,
 * `webkitLineClamp` → `-webkit-transform`, `-webkit-line-clamp`), `cssFloat` → `float`; a name in kebab-case
 * (`-webkit-line-clamp`) and a custom property (`--accent`) stay as written, the latter since its name is
 * case-sensitive.
 *
 * @param name - The name of the property.
 * @returns The name in CSS.
 */
export function toCssPropertyName(name: string): string {
  if (name.startsWith('--')) {
    return name;
  }

  if (name === 'cssFloat') {
    return 'float';
  }

  const kebabCase = name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
  return CAMEL_CASE_VENDOR_PREFIX.test(name) ? `-${kebabCase}` : kebabCase;
}

/**
 * Splits the text of a `class` attribute into its classes, separated by ASCII whitespace, each once.
 *
 * @param text - The text of the attribute.
 * @returns The classes, in order, `undefined` when there are none.
 */
export function splitClasses(text: string): string[] | undefined {
  const tokens = text.split(/[\t\n\f\r ]+/);
  let classes: string[] | undefined;
  // Past a few classes they are looked up in a set: a text from a user could hold thousands
  let seen: Set<string> | undefined;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (!token || (seen ? seen.has(token) : classes?.includes(token))) {
      continue;
    }

    if (!classes) {
      classes = [token];
    } else {
      classes.push(token);
      if (seen) {
        seen.add(token);
      } else if (classes.length > LINEAR_LOOKUP_LIMIT) {
        seen = new Set(classes);
      }
    }
  }

  return classes;
}

/**
 * The number of items up to which a list is searched one item after the other for a duplicate (see
 * {@link splitClasses}, {@link parseStyleDeclarations}), past which a set or a map holds them: a text bound from the
 * values of a user may hold thousands, and searching the list for each one would take a time quadratic in their number.
 */
export const LINEAR_LOOKUP_LIMIT = 16;

/**
 * Parses the text of a `style` attribute into its declarations, as a flat list of names and values
 * (`['display', 'flex', 'gap', '4px']`). The declarations are separated by `;` and the name from the value by the first
 * `:`, both outside parentheses and quotes, so that `url(a;b)`, `var(--x, a)` and `"a;b"` stay whole. The name of a
 * property that is not custom is lowercased, as CSS compares them, and a value keeps `!important`, normalized to
 * ` !important`. A declaration without name or value is left out, and a property declared
 * twice keeps its last value, as the browser does.
 *
 * @param text - The text of the attribute.
 * @returns The names and the values, `undefined` when there are none.
 */
export function parseStyleDeclarations(text: string): string[] | undefined {
  let declarations: string[] | undefined;
  let start = 0;
  let colon = -1;
  let depth = 0;
  let quote = '';
  for (let i = 0; i <= text.length; i++) {
    const char = text[i];
    if (quote) {
      if (char === '\\') {
        i++;
      } else if (char === quote) {
        quote = '';
      }

      continue;
    }

    switch (char) {
      case '"':
      case '\'':
        quote = char;
        break;

      case '(':
        depth++;
        break;

      case ')':
        depth && depth--;
        break;

      case ':':
        if (!depth && colon === -1) {
          colon = i;
        }
        break;

      case ';':
      case undefined:
        if (!depth || char === undefined) {
          declarations = addDeclaration(declarations, text, start, colon, i);
          start = i + 1;
          colon = -1;
          depth = 0;
        }
        break;
    }
  }

  return declarations && keepLastDeclarations(declarations);
}

/**
 * Adds a declaration of the text of a `style` attribute to the list (see {@link keepLastDeclarations}).
 *
 * @param declarations - The declarations found so far.
 * @param text - The text of the attribute.
 * @param start - The offset the declaration starts at.
 * @param colon - The offset of the `:` separating its name from its value, `-1` when it has none.
 * @param end - The offset the declaration ends at.
 * @returns The declarations.
 */
function addDeclaration(declarations: string[] | undefined, text: string, start: number, colon: number, end: number): string[] | undefined {
  if (colon === -1) {
    return declarations;
  }

  const written = text.slice(start, colon).trim();
  const trimmed = text.slice(colon + 1, end).trim();
  const important = findImportant(trimmed);
  const value = important === -1 ? trimmed : `${trimmed.slice(0, important)} !important`;
  if (!written || !value || value === ' !important') {
    return declarations;
  }

  const name = written.startsWith('--') ? written : written.toLowerCase();
  if (!declarations) {
    return [name, value];
  }

  declarations.push(name, value);
  return declarations;
}

/**
 * Keeps of the declarations of a property declared more than once the last one, at its place, in a time linear in their
 * number: the names are looked up at the even indexes only, since a value can be written as a name
 * (`will-change: transform`).
 *
 * @param declarations - The names and the values, in the order they are written.
 * @returns The declarations, each property once.
 */
function keepLastDeclarations(declarations: string[]): string[] {
  if (declarations.length <= LINEAR_LOOKUP_LIMIT * 2) {
    for (let i = declarations.length - 2; i > 0; i -= 2) {
      const name = declarations[i];
      for (let j = i - 2; j >= 0; j -= 2) {
        if (declarations[j] === name) {
          declarations.splice(j, 2);
          i -= 2;
        }
      }
    }

    return declarations;
  }

  const last = new Map<string, number>();
  for (let i = 0; i < declarations.length; i += 2) {
    last.set(declarations[i], i);
  }

  if (last.size * 2 === declarations.length) {
    return declarations;
  }

  const kept = new Array<string>();
  for (let i = 0; i < declarations.length; i += 2) {
    if (last.get(declarations[i]) === i) {
      kept.push(declarations[i], declarations[i + 1]);
    }
  }

  return kept;
}

/**
 * Gives the priority a value of a style property is written with: `'important'` for a value ending with `!important`.
 *
 * @param value - The value, as {@link parseStyleDeclarations} gives it, or as a binding computes it.
 * @returns The priority, empty when there is none.
 */
export function stylePriority(value: string): string {
  return findImportant(value) === -1 ? '' : 'important';
}

/**
 * Gives a value of a style property without the `!important` it may end with (see {@link stylePriority}).
 *
 * @param value - The value, as {@link parseStyleDeclarations} gives it, or as a binding computes it.
 * @returns The value without priority.
 */
export function styleValue(value: string): string {
  const important = findImportant(value);
  return important === -1 ? value : value.slice(0, important);
}

/**
 * Finds the priority a value of a style property ends with: `!important`, matched case-insensitively, with the
 * whitespace around the `!` and after it.
 *
 * N.B. It scans the value from its last `!`, in linear time: the regular expression `/\s*!\s*important\s*$/i` it replaces
 * tried the whitespace from every offset, quadratic in a long run of spaces, and a value bound to a style may come from a
 * user (40,000 spaces took 1.7 s). Do not match it with an unanchored regular expression.
 *
 * @param value - The value.
 * @returns The offset of the whitespace before the `!`, `-1` when the value does not end with the priority.
 */
function findImportant(value: string): number {
  const bang = value.lastIndexOf('!');
  return bang !== -1 && value.slice(bang + 1).trim().toLowerCase() === 'important' ? value.slice(0, bang).trimEnd().length : -1;
}
