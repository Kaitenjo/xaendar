/**
 * A comment, a closing tag or the beginning of an opening one, each with its name, or what tells an interpolation: its `{`,
 * the `}` or the end of the line it does not go past.
 */
const MARKUP = /<!--[^]*?(?<commentEnd>-->|$)|<\/(?<closed>[a-z][\w:.-]*)|<(?<opened>[a-z][\w:.-]*)|[{}\n]/gi;

/**
 * What follows the name of an opening tag, up to the `>` ending it. A `>` inside a string, the parentheses of a block or of a
 * directive, the type arguments of a directive (`@@tip<string>`) or the square brackets of a class binding
 * (`class.[&>p]:mt-4`), which end at a whitespace when nothing closes them, does not end it. It stops before a string or
 * parentheses still open, and before the `<` of another tag.
 *
 * It takes any text, an empty one included, and nothing after it can send it back: it reads the tag once.
 */
const TAG_ITEMS = /(?:[^<>"'([]+|\[(?:[^\s"<[\]]|\[[^\s"<[\]]*\])*\]?|"[^"]*"|'[^']*'|\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)|(?<=[\w$])<(?:[^<>]|<[^<>]*>)*>)*/y;

/**
 * The HTML elements that have no closing tag.
 */
const VOID_ELEMENT = /^(?:area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;

/**
 * The elements a text of a template leaves open.
 */
export type OpenElements = {
  /**
   * Their names, the innermost last.
   */
  readonly names: readonly string[];
  /**
   * Whether the text ends with the opening tag of the innermost one.
   */
  readonly endsWithOpeningTag: boolean;
};

/**
 * Finds the elements left open at the end of a text, reading it once: it runs in the process of all the extensions of
 * VS Code, at a key typed in a template that may hold any text.
 *
 * @param text - The template, up to the cursor.
 * @returns The elements, `undefined` when the text ends in a comment or in a tag, as after a string left open in one.
 */
export function findOpenElements(text: string): OpenElements | undefined {
  const names = new Array<string>();
  // How many open elements each name closes: looking for an end tag closing nothing among all of them would take too long
  const counts = new Map<string, number>();
  let inInterpolation = false;
  let openedAt = -1;

  MARKUP.lastIndex = 0;
  for (let match = MARKUP.exec(text); match; match = MARKUP.exec(text)) {
    const { commentEnd, closed, opened } = match.groups!;
    if (commentEnd === undefined && !closed && !opened) {
      inInterpolation = match[0] === '{';
      continue;
    }

    // The type arguments of an interpolation (`{ size<string>() }`) are not a tag
    if (opened && inInterpolation && /[\w$]/.test(text[match.index - 1])) {
      continue;
    }

    // The brace before a tag was the one of a block
    inInterpolation = false;
    if (commentEnd === '') {
      return undefined;
    }

    if (closed) {
      closeElement(names, counts, closed);
    } else if (opened) {
      TAG_ITEMS.lastIndex = MARKUP.lastIndex;
      TAG_ITEMS.exec(text);
      const end = TAG_ITEMS.lastIndex;
      if (text[end] === '>') {
        MARKUP.lastIndex = end + 1;
        if (text[end - 1] !== '/' && !VOID_ELEMENT.test(opened)) {
          names.push(opened);
          count(counts, opened, 1);
          openedAt = end + 1;
        }
      } else if (text[end] === '<') {
        MARKUP.lastIndex = end;
      } else {
        return undefined;
      }
    }
  }

  return { names, endsWithOpeningTag: openedAt === text.length };
}

/**
 * Closes the innermost open element an end tag closes, if any, and the ones left open in it.
 *
 * @param names - The names of the open elements, the innermost last, emptied in place.
 * @param counts - How many of them each name closes.
 * @param closed - The name of the end tag.
 */
function closeElement(names: string[], counts: Map<string, number>, closed: string): void {
  if (!counts.get(closed)) {
    return;
  }

  let name: string;
  do {
    // ! is a safe assertion: one of the elements has the name
    name = names.pop()!;
    count(counts, name, -1);
  } while (name !== closed && removeScope(name) !== closed);
}

/**
 * Counts an element among the ones its name closes, and the name without its scope: `<legacy:acme-card>` can be closed by
 * `</acme-card>`.
 *
 * @param counts - How many open elements each name closes.
 * @param name - The name of the element.
 * @param added - What to add: 1 for an element opened, -1 for one closed.
 */
function count(counts: Map<string, number>, name: string, added: number): void {
  for (const closer of new Set([name, removeScope(name)])) {
    counts.set(closer, (counts.get(closer) ?? 0) + added);
  }
}

/**
 * Removes the scope of the name of an element.
 *
 * @param name - The name, e.g. `legacy:acme-card`.
 * @returns The name without it, e.g. `acme-card`.
 */
function removeScope(name: string): string {
  return name.slice(name.indexOf(':') + 1);
}
