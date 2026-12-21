import { KEY_MODIFIERS, parseKeyEvent } from '@xaendar/internals';

/**
 * What a keyboard event tells of the key pressed: the key it types, the physical key, and the modifiers held.
 */
export type KeyInit = Required<Pick<KeyboardEventInit, 'key' | 'code' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'>>;

/**
 * The `key` and the `code` of a key the syntax of the key filters names by a word, by that word in lowercase: the
 * filters read keys in lowercase, while the browser gives them, and the directives compare them, in their exact case.
 * A modifier pressed alone is its left key.
 */
const NAMED_KEYS = new Map<string, readonly [key: string, code: string]>([
  ['enter', ['Enter', 'Enter']],
  ['tab', ['Tab', 'Tab']],
  ['escape', ['Escape', 'Escape']],
  ['space', [' ', 'Space']],
  ['dot', ['.', 'Period']],
  ['backspace', ['Backspace', 'Backspace']],
  ['delete', ['Delete', 'Delete']],
  ['insert', ['Insert', 'Insert']],
  ['home', ['Home', 'Home']],
  ['end', ['End', 'End']],
  ['pageup', ['PageUp', 'PageUp']],
  ['pagedown', ['PageDown', 'PageDown']],
  ['arrowup', ['ArrowUp', 'ArrowUp']],
  ['arrowdown', ['ArrowDown', 'ArrowDown']],
  ['arrowleft', ['ArrowLeft', 'ArrowLeft']],
  ['arrowright', ['ArrowRight', 'ArrowRight']],
  ['capslock', ['CapsLock', 'CapsLock']],
  ['contextmenu', ['ContextMenu', 'ContextMenu']],
  ['shift', ['Shift', 'ShiftLeft']],
  ['control', ['Control', 'ControlLeft']],
  ['alt', ['Alt', 'AltLeft']],
  ['meta', ['Meta', 'MetaLeft']],
  ...Array.from({ length: 12 }, (_, i): [string, readonly [string, string]] => [`f${i + 1}`, [`F${i + 1}`, `F${i + 1}`]])
]);

/**
 * The physical keys of the characters that are neither letters nor digits, on a US keyboard.
 */
const CHARACTER_CODES = new Map([
  [' ', 'Space'],
  ['.', 'Period'],
  [',', 'Comma'],
  ['-', 'Minus'],
  ['=', 'Equal'],
  ['[', 'BracketLeft'],
  [']', 'BracketRight'],
  ['\\', 'Backslash'],
  [';', 'Semicolon'],
  ['\'', 'Quote'],
  ['/', 'Slash'],
  ['`', 'Backquote'],
  ['\n', 'Enter']
]);

/**
 * The `key` and the `code` of a physical key by its code in lowercase, which a filter by code (`code.arrowleft`)
 * names: the keys named by a word, the characters of {@link CHARACTER_CODES} and the right keys of the modifiers. The
 * letters and the digits are read by {@link keyOfCode}.
 */
const CODES = new Map<string, readonly [key: string, code: string]>([
  ...Array.from(NAMED_KEYS.values(), ([key, code]): [string, readonly [string, string]] => [code.toLowerCase(), [key, code]]),
  ...Array.from(CHARACTER_CODES, ([key, code]): [string, readonly [string, string]] => [code.toLowerCase(), [key === '\n' ? 'Enter' : key, code]]),
  ['shiftright', ['Shift', 'ShiftRight']],
  ['controlright', ['Control', 'ControlRight']],
  ['altright', ['Alt', 'AltRight']],
  ['metaright', ['Meta', 'MetaRight']]
]);

/**
 * Matches a letter of the Latin alphabet.
 */
const LETTER_RE = /^[a-z]$/i;

/**
 * Matches a digit.
 */
const DIGIT_RE = /^\d$/;

/**
 * Matches the code of a letter (`keya`) or of a digit of the main block (`digit1`), in lowercase.
 */
const CHARACTER_CODE_RE = /^(?:key([a-z])|digit(\d))$/;

/**
 * Reads the keyboard event a key written in the syntax of the key filters of the templates stands for (`enter`,
 * `shift.tab`, `control.shift.z`, `code.keya`), as `parseKeyEvent` of `@xaendar/internals` reads it after `keydown.`:
 * the modifiers, in any order, then the key. A key named by a word takes its exact case (`arrowright` is
 * `ArrowRight`, `space` is `' '` and `dot` is `'.'`), a letter is lowercase unless Shift is held or the letter is written
 * in uppercase (`A`, which holds Shift), a character takes the physical key of a US keyboard (`a` is `KeyA`, `1` is
 * `Digit1`), and a word the syntax does not know is sent as written, without physical key (`MediaPlayPause`). A filter
 * by code gives the physical key, and the key it types (`code.keya` types `a`; `Unidentified` for a code it does not
 * know, sent as written). A modifier pressed alone holds itself (`shift` holds Shift), as in the browser.
 *
 * @param keys - The key and its modifiers.
 * @returns The key, the physical key and the modifiers of the event.
 * @throws If the text names no key, or a modifier that does not exist, or twice.
 */
export function keyInitOf(keys: string): KeyInit {
  const filter = parseKeyEvent(`keydown.${keys}`)!;
  const written = keys.slice(keys.lastIndexOf('.') + 1);
  const shift = (filter.modifiers & KEY_MODIFIERS.shift) !== 0 || (written.length === 1 && written !== written.toLowerCase());
  const [key, code] = filter.code ? keyOfCode(filter.key, written) : keyOfName(filter.key, written);
  return {
    key: shift && LETTER_RE.test(key) ? key.toUpperCase() : key,
    code,
    altKey: (filter.modifiers & KEY_MODIFIERS.alt) !== 0 || key === 'Alt',
    ctrlKey: (filter.modifiers & KEY_MODIFIERS.control) !== 0 || key === 'Control',
    metaKey: (filter.modifiers & KEY_MODIFIERS.meta) !== 0 || key === 'Meta',
    shiftKey: shift || key === 'Shift'
  };
}

/**
 * Reads the keyboard event typing a character, as written in a field: the character itself, the physical key of a US
 * keyboard, and Shift for a letter in uppercase. A line break is the Enter key.
 *
 * @param character - The character.
 * @returns The key, the physical key and the modifiers of the event.
 */
export function keyInitOfCharacter(character: string): KeyInit {
  return {
    key: character === '\n' ? 'Enter' : character,
    code: codeOfCharacter(character),
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: character !== character.toLowerCase()
  };
}

/**
 * Reads the key and the physical key of a key named in a filter by its key.
 *
 * @param name - The key, in lowercase.
 * @param written - The key as written, kept for a word the syntax does not know.
 * @returns The key and the physical key.
 */
function keyOfName(name: string, written: string): readonly [key: string, code: string] {
  return NAMED_KEYS.get(name) ?? (name.length === 1 ? [name, codeOfCharacter(name)] : [written, '']);
}

/**
 * Reads the key and the physical key of a key named in a filter by its code.
 *
 * @param code - The code, in lowercase.
 * @param written - The code as written, kept for a code the syntax does not know.
 * @returns The key and the physical key.
 */
function keyOfCode(code: string, written: string): readonly [key: string, code: string] {
  const character = CHARACTER_CODE_RE.exec(code);
  if (character) {
    const [, letter, digit] = character;
    return letter ? [letter, `Key${letter.toUpperCase()}`] : [digit, `Digit${digit}`];
  }

  return CODES.get(code) ?? ['Unidentified', written];
}

/**
 * Gives the physical key typing a character on a US keyboard.
 *
 * @param character - The character.
 * @returns The code of the key, empty for a character without one.
 */
function codeOfCharacter(character: string): string {
  if (LETTER_RE.test(character)) {
    return `Key${character.toUpperCase()}`;
  }

  return DIGIT_RE.test(character) ? `Digit${character}` : CHARACTER_CODES.get(character) ?? '';
}
