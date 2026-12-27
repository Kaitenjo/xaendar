import type { ElementAttributes } from '../types/element-attributes.type';

/**
 * The prefix of the attributes a `dataset` holds.
 */
const PREFIX = 'data-';

/**
 * Creates the `dataset` of an element of the server DOM: its `data-*` attributes read, written and removed by their
 * camelCase names (`dataset.userId` for `data-user-id`), as in a browser.
 *
 * @param owner - The element owning the attributes.
 * @returns The `dataset`.
 */
export function createServerDataset(owner: ElementAttributes): Record<string, string | undefined> {
  return new Proxy<Record<string, string | undefined>>({}, {
    get: (target, key) => read(owner, key) ?? Reflect.get(target, key),
    has: (target, key) => read(owner, key) !== undefined || Reflect.has(target, key),
    set: (_target, key, value) => {
      owner.setAttribute(toAttributeName(String(key)), value);
      return true;
    },
    deleteProperty: (_target, key) => {
      if (read(owner, key) !== undefined) {
        owner.removeAttribute(toAttributeName(String(key)));
      }

      return true;
    },
    ownKeys: () => {
      const names = owner.getAttributeNames();
      const keys = new Array<string>();
      for (let i = 0; i < names.length; i++) {
        if (names[i].startsWith(PREFIX)) {
          keys.push(names[i].slice(PREFIX.length).replace(/-[a-z]/g, match => match[1].toUpperCase()));
        }
      }

      return keys;
    },
    getOwnPropertyDescriptor: (_target, key) => {
      const value = read(owner, key);
      return value === undefined ? undefined : { value, writable: true, enumerable: true, configurable: true };
    }
  });
}

/**
 * Reads the attribute of a key.
 *
 * @param owner - The element owning the attributes.
 * @param key - The key.
 * @returns The value, `undefined` without the attribute, and for a key naming none.
 */
function read(owner: ElementAttributes, key: string | symbol): string | undefined {
  return typeof key === 'symbol' || /-[a-z]/.test(key) ? undefined : owner.getAttribute(toAttributeName(key)) ?? undefined;
}

/**
 * Converts a key into the name of its attribute (`userId` → `data-user-id`).
 *
 * @param key - The key.
 * @returns The name.
 * @throws A `SyntaxError` for a key holding a hyphen before a lowercase letter, as a browser.
 */
function toAttributeName(key: string): string {
  if (/-[a-z]/.test(key)) {
    throw new DOMException(`"${key}" is not a valid name of the dataset: write it in camelCase.`, 'SyntaxError');
  }

  return `${PREFIX}${key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)}`;
}
