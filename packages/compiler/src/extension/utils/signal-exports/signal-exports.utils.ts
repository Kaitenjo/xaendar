import { isValidIdentifier } from '../../../parser/utils/identifier/identifier.utils';
import type { ExtensionSignalExports } from '../../types/extension-signal-exports.type';

/**
 * The lists of names a declaration of signals holds.
 */
const LISTS = ['functions', 'types'] as const;

/**
 * Ensures a declaration of the signals of a module can be read, whoever writes it: an extension (`signalModules`) or the
 * `package.json` of a package (`xaendar.signals`).
 *
 * @param value - The declaration.
 * @param subject - What names it in the message, which starts with it.
 * @throws If it is not an object, declares no name, or a list is not one of names.
 */
export function assertSignalExports(value: unknown, subject: string): asserts value is ExtensionSignalExports {
  const example = 'write the names the module exports, e.g. { "functions": ["store"], "types": ["Store"] }';
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${subject} are not an object: ${example}`);
  }

  let count = 0;
  for (let i = 0; i < LISTS.length; i++) {
    const { [LISTS[i]]: names = [] } = value as Record<string, unknown>;
    if (!Array.isArray(names) || !names.every(name => typeof name === 'string' && isValidIdentifier(name))) {
      throw new Error(`${subject} have "${LISTS[i]}" that is not a list of names: ${example}`);
    }

    count += names.length;
  }

  if (!count) {
    throw new Error(`${subject} name nothing: ${example}`);
  }
}
