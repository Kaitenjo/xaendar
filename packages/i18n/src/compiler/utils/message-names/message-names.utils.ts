import { digest } from '../digest/digest.utils';

/**
 * The length of a name no other message has: short, and long enough that few of the thousands of an application meet.
 */
const NAME_LENGTH = 3;

/**
 * Gives each message some language translates a name for a build holding every locale, which its code and its compiled catalogs
 * write in place of the id: an id is about eleven random characters, which no compression shortens, only for the code to find an
 * entry of the catalogs of the same build. The ids stay the ones of the catalogs, of the errors and of the tools.
 *
 * A name is the start of a digest of the id, longer where two of them begin alike, so that a message added to an application
 * leaves nearly all the others, and the files the browsers stored, as they are.
 *
 * @example
 * const names = nameMessages({ it: { 'home.title': 'Ciao' } }); // { 'home.title': 'k3f' }
 * compileCatalog({ 'home.title': 'Ciao' }, names); // { k3f: 'Ciao' }
 *
 * @param catalogs - The translations of every locale by id of message, the ones the extension is given.
 * @returns The names by id, for the option `names` of the extension and for `compileCatalog`.
 */
export function nameMessages(catalogs: Readonly<Record<string, Readonly<Record<string, string>>>>): Readonly<Record<string, string>> {
  const ids = new Set<string>();
  for (const catalog of Object.values(catalogs)) {
    for (const [id, translation] of Object.entries(catalog)) {
      if (translation) {
        ids.add(id);
      }
    }
  }

  const taken = new Set<string>();
  const names = new Array<[string, string]>();
  // In an order of their own: the one of the catalogs must not decide which of two messages keeps the shorter name
  for (const id of [...ids].sort()) {
    // From the end: the first characters of a digest are not as random as the others
    const text = digest(id).split('').reverse().join('');
    let length = NAME_LENGTH;
    let name: string;
    do {
      // Two ids of the same digest differ by the dots no digest holds
      name = text.slice(0, length).padEnd(length++, '.');
    } while (taken.has(name));

    taken.add(name);
    names.push([id, name]);
  }

  // Not by assignment: an id may be `__proto__`
  return Object.fromEntries(names);
}

/**
 * Gives what the code and the compiled catalogs of a build holding every locale call a message by.
 *
 * @param id - The id of the message.
 * @param names - The names of the messages (see {@link nameMessages}), `undefined` for a build calling them by their ids.
 * @returns The name, an empty text for a message without one: no language translates it, so no catalog has an entry of it.
 */
export function getMessageName(id: string, names: Readonly<Record<string, string>> | undefined): string {
  if (!names) {
    return id;
  }

  return Object.hasOwn(names, id) ? names[id] : '';
}
