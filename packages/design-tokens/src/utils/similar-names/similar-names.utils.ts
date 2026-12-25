/**
 * Counts the changes leading from a text to another: a character added, removed or replaced, or two neighbours swapped.
 *
 * @param from - A text.
 * @param to - The other one.
 * @returns The number of changes.
 */
export function countChanges(from: string, to: string): number {
  let previous = new Array<number>();
  let current = Array.from({ length: to.length + 1 }, (_, index) => index);
  for (let i = 1; i <= from.length; i++) {
    const next = [i];
    for (let j = 1; j <= to.length; j++) {
      const same = from[i - 1] === to[j - 1];
      next[j] = Math.min(current[j] + 1, next[j - 1] + 1, current[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && from[i - 1] === to[j - 2] && from[i - 2] === to[j - 1]) {
        next[j] = Math.min(next[j], previous[j - 2] + 1);
      }
    }

    previous = current;
    current = next;
  }

  return current[to.length];
}

/**
 * Tells whether a name is most likely another one written wrong (`--app-acent` for `--app-accent`): one word of it differs
 * by a change every four characters (two at most), or only the hyphens or the case do. Short words (`--app-bg` and
 * `--app-fg`) and numbers (`--space-1` and `--space-2`) are names of their own.
 *
 * @param name - The name.
 * @param other - The other one.
 * @returns `true` when it is.
 */
export function isMisspelling(name: string, other: string): boolean {
  if (name === other) {
    return false;
  }

  const bare = (text: string): string => text.replaceAll('-', '').toLowerCase();
  if (bare(name) === bare(other)) {
    return true;
  }

  const words = name.split('-');
  const others = other.split('-');
  const differing = words.flatMap((word, index) => word === others[index] ? [] : [index]);
  if (words.length !== others.length || differing.length !== 1) {
    return false;
  }

  const [word, target] = [words[differing[0]], others[differing[0]]];
  return word.replace(/\d+/g, '') !== target.replace(/\d+/g, '') && countChanges(word, target) <= Math.min(2, Math.floor(Math.max(word.length, target.length) / 4));
}

/**
 * Finds the name closest to one that does not exist, to suggest it.
 *
 * @param name - The name.
 * @param candidates - The names that exist.
 * @returns The closest one, `undefined` when none differs by less than a third of the name.
 */
export function findClosestName(name: string, candidates: Iterable<string>): string | undefined {
  let closest: string | undefined;
  let changes = Math.floor((name.length - 2) / 3) + 1;
  for (const candidate of candidates) {
    // The changes are no less than the difference of the lengths
    if (Math.abs(candidate.length - name.length) < changes) {
      const count = countChanges(name, candidate);
      if (count < changes) {
        closest = candidate;
        changes = count;
      }
    }
  }

  return closest;
}
