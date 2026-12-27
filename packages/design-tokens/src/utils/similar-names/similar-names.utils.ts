/**
 * How much the names of a file can be compared with the ones of its project, by each search: the characters of one times the
 * characters of the other. Thousands of unknown names in a project with thousands of tokens, or two names of thousands of
 * characters, would keep the editor waiting.
 */
export const MAX_COMPARED = 50_000_000;

/**
 * What going through a name takes, as so many characters compared.
 */
const NAME_COST = 10;

/**
 * What counting the changes between two texts takes, however short they are, as so many characters compared.
 */
const COUNT_COST = 100;

/**
 * A search of the name another one was meant to be, `undefined` when it finds none.
 */
type NameSearch = (name: string) => string | undefined;

/**
 * A name as it is compared with the ones it may be written wrong for: without hyphens and in lower case, and its words.
 */
type Spelling = { readonly name: string, readonly bare: string, readonly words: readonly string[] };

/**
 * Counts the changes leading from a text to another: a character added, removed or replaced, or two neighbours swapped.
 *
 * @param from - A text.
 * @param to - The other one.
 * @returns The number of changes.
 */
export function countChanges(from: string, to: string): number {
  let beforePrevious = new Array<number>();
  let previous = new Array<number>();
  let current = Array.from({ length: to.length + 1 }, (_, index) => index);
  for (let i = 1; i <= from.length; i++) {
    [beforePrevious, previous, current] = [previous, current, beforePrevious];
    current[0] = i;
    for (let j = 1; j <= to.length; j++) {
      const same = from.charCodeAt(i - 1) === to.charCodeAt(j - 1);
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && from.charCodeAt(i - 1) === to.charCodeAt(j - 2) && from.charCodeAt(i - 2) === to.charCodeAt(j - 1)) {
        current[j] = Math.min(current[j], beforePrevious[j - 2] + 1);
      }
    }
  }

  return current[to.length];
}

/**
 * Creates the search of the name another one most likely is, written wrong (`--app-acent` for `--app-accent`): one word of it
 * differs by a change every four characters (two at most), or only the hyphens or the case do. Short words (`--app-bg` and
 * `--app-fg`) and numbers (`--space-1` and `--space-2`) are names of their own.
 *
 * @param candidates - The names that exist, read only when one is looked for, which is none of them.
 * @param budget - How much it can compare (see {@link MAX_COMPARED}).
 * @returns The search, which gives the first name it can be.
 */
export function createMisspellingSearch(candidates: Iterable<string>, budget = MAX_COMPARED): NameSearch {
  let left = budget;
  let spellings: readonly Spelling[] | undefined;
  return remember(name => {
    spellings ??= Array.from(candidates, readSpelling);
    const { bare, words } = readSpelling(name);
    for (const other of spellings) {
      left -= NAME_COST + words.length;
      if (left < 0) {
        return undefined;
      }

      if (bare === other.bare) {
        return other.name;
      }

      const index = words.length === other.words.length ? findDifferingWord(words, other.words) : -1;
      const [word, target] = [words[index] ?? '', other.words[index] ?? ''];
      const allowed = Math.min(2, Math.floor(Math.max(word.length, target.length) / 4));
      // The changes are no less than the difference of the lengths
      if (allowed && Math.abs(word.length - target.length) <= allowed && word.replace(/\d+/g, '') !== target.replace(/\d+/g, '')) {
        left -= COUNT_COST + word.length * target.length;
        if (left >= 0 && countChanges(word, target) <= allowed) {
          return other.name;
        }
      }
    }

    return undefined;
  });
}

/**
 * Creates the search of the name closest to one that does not exist, to suggest it.
 *
 * @param candidates - The names that exist.
 * @param budget - How much it can compare (see {@link MAX_COMPARED}).
 * @returns The search, which gives nothing when no name differs by less than a third of the one looked for.
 */
export function createClosestSearch(candidates: Iterable<string>, budget = MAX_COMPARED): NameSearch {
  let left = budget;
  let names: readonly string[] | undefined;
  return remember(name => {
    names ??= Array.from(candidates);
    let closest: string | undefined;
    let changes = Math.floor((name.length - 2) / 3) + 1;
    for (const candidate of names) {
      left -= NAME_COST;
      if (Math.abs(candidate.length - name.length) < changes) {
        left -= COUNT_COST + name.length * candidate.length;
        // One found among some of the names could be far from the closest
        if (left < 0) {
          return undefined;
        }

        const count = countChanges(name, candidate);
        if (count < changes) {
          closest = candidate;
          changes = count;
        }
      }
    }

    return closest;
  });
}

/**
 * Makes a search look for each name once.
 *
 * @param find - The search.
 * @returns The same, remembering what it finds.
 */
function remember(find: NameSearch): NameSearch {
  const found = new Map<string, string | undefined>();
  return name => {
    if (!found.has(name)) {
      found.set(name, find(name));
    }

    return found.get(name);
  };
}

/**
 * Reads how a name is spelled.
 *
 * @param name - The name.
 * @returns Its spelling.
 */
function readSpelling(name: string): Spelling {
  const words = name.split('-');
  return { name, bare: words.join('').toLowerCase(), words };
}

/**
 * Finds the only word two names of as many words differ by.
 *
 * @param words - The words of a name.
 * @param others - The words of the other one.
 * @returns Its index, -1 when more than one differs.
 */
function findDifferingWord(words: readonly string[], others: readonly string[]): number {
  const index = words.findIndex((word, position) => word !== others[position]);
  return words.every((word, position) => position <= index || word === others[position]) ? index : -1;
}
