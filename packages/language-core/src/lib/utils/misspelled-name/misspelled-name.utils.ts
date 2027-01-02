/**
 * The shortest name compared letter by letter: one edit away from a shorter one there is almost any other.
 */
const SHORTEST = 3;
/**
 * The longest name of which a letter changed is another word rather than a mistake (`lane` and `lang`, `tone` and `zone`).
 */
const LONGEST_WORD = 4;
/**
 * The length from which a name may hold two mistakes.
 */
const TWO_MISTAKES = 12;

/**
 * Finds the name a written one most likely stands for: the same one without its hyphens or its case (`user-name` for
 * `userName`), or else the closest one a mistake away, a letter more, less, changed or exchanged with the next one
 * (`placehodler` for `placeholder`).
 *
 * @example
 * findMisspelledName('tpye', ['name', 'type']); // 'type'
 *
 * @param written - The name written, which is none of `names`.
 * @param names - The names that exist.
 * @param exact - Whether only the hyphens and the case may differ.
 * @returns The name meant, `undefined` when none is close enough.
 */
export function findMisspelledName(written: string, names: Iterable<string>, exact = false): string | undefined {
  const text = normalize(written);
  let closest: string | undefined;
  let least = Infinity;
  for (const name of names) {
    const other = normalize(name);
    if (other === text) {
      return name;
    }

    const changes = exact ? Infinity : countMistakes(text, other);
    if (changes < least) {
      closest = name;
      least = changes;
    }
  }

  return closest;
}

/**
 * Gives a name without what only the way of writing it changes.
 *
 * @param name - The name.
 * @returns The name in lower case, without hyphens.
 */
function normalize(name: string): string {
  return name.replaceAll('-', '').toLowerCase();
}

/**
 * Counts the mistakes between two names.
 *
 * @param written - The name written.
 * @param name - The name that exists.
 * @returns The mistakes, `Infinity` when they are too many for names this long.
 */
function countMistakes(written: string, name: string): number {
  const longest = Math.max(written.length, name.length);
  const allowed = longest < TWO_MISTAKES ? 1 : 2;
  if (Math.min(written.length, name.length) < SHORTEST || Math.abs(written.length - name.length) > allowed) {
    return Infinity;
  }

  const change = longest > LONGEST_WORD ? 1 : Infinity;
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: name.length + 1 }, (_, index) => index);
  for (let i = 1; i <= written.length; i++) {
    const row = [i];
    for (let j = 1; j <= name.length; j++) {
      const same = written[i - 1] === name[j - 1];
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (same ? 0 : change));
      if (i > 1 && j > 1 && written[i - 1] === name[j - 2] && written[i - 2] === name[j - 1]) {
        row[j] = Math.min(row[j], beforePrevious[j - 2] + 1);
      }
    }

    beforePrevious = previous;
    previous = row;
  }

  const mistakes = previous[name.length];
  return mistakes > allowed ? Infinity : mistakes;
}
