import { describe, expect, it } from 'vitest';
import { keyInitOf, keyInitOfCharacter } from './key-init.util';

/**
 * The init of a key pressed without modifiers.
 */
const plain = (key: string, code: string) => ({ key, code, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false });

describe('keyInitOf', () => {
  it('gives the keys named by a word their exact case and their physical key', () => {
    expect(keyInitOf('enter')).toEqual(plain('Enter', 'Enter'));
    expect(keyInitOf('arrowright')).toEqual(plain('ArrowRight', 'ArrowRight'));
    expect(keyInitOf('space')).toEqual(plain(' ', 'Space'));
    expect(keyInitOf('dot')).toEqual(plain('.', 'Period'));
    expect(keyInitOf('esc')).toEqual(plain('Escape', 'Escape'));
    expect(keyInitOf('Escape')).toEqual(plain('Escape', 'Escape'));
    expect(keyInitOf('pagedown')).toEqual(plain('PageDown', 'PageDown'));
    expect(keyInitOf('f12')).toEqual(plain('F12', 'F12'));
  });

  it('gives a character the physical key of a US keyboard, a letter in uppercase holding Shift', () => {
    expect(keyInitOf('a')).toEqual(plain('a', 'KeyA'));
    expect(keyInitOf('A')).toEqual({ ...plain('A', 'KeyA'), shiftKey: true });
    expect(keyInitOf('shift.a')).toEqual({ ...plain('A', 'KeyA'), shiftKey: true });
    expect(keyInitOf('1')).toEqual(plain('1', 'Digit1'));
    expect(keyInitOf('shift.1')).toEqual({ ...plain('1', 'Digit1'), shiftKey: true });
    expect(keyInitOf('/')).toEqual(plain('/', 'Slash'));
    expect(keyInitOf('+')).toEqual(plain('+', ''));
  });

  it('reads the modifiers in any order, a modifier pressed alone holding itself', () => {
    expect(keyInitOf('control.shift.z')).toEqual({ ...plain('Z', 'KeyZ'), ctrlKey: true, shiftKey: true });
    expect(keyInitOf('meta.alt.s')).toEqual({ ...plain('s', 'KeyS'), altKey: true, metaKey: true });
    expect(keyInitOf('shift.tab')).toEqual({ ...plain('Tab', 'Tab'), shiftKey: true });
    expect(keyInitOf('shift')).toEqual({ ...plain('Shift', 'ShiftLeft'), shiftKey: true });
    expect(keyInitOf('control')).toEqual({ ...plain('Control', 'ControlLeft'), ctrlKey: true });
    expect(keyInitOf('alt')).toEqual({ ...plain('Alt', 'AltLeft'), altKey: true });
    expect(keyInitOf('meta')).toEqual({ ...plain('Meta', 'MetaLeft'), metaKey: true });
  });

  it('sends a word it does not know as written, without physical key', () => {
    expect(keyInitOf('MediaPlayPause')).toEqual(plain('MediaPlayPause', ''));
  });

  it('reads a filter by code: the physical key, and the key it types', () => {
    expect(keyInitOf('code.keya')).toEqual(plain('a', 'KeyA'));
    expect(keyInitOf('shift.code.KeyA')).toEqual({ ...plain('A', 'KeyA'), shiftKey: true });
    expect(keyInitOf('code.digit7')).toEqual(plain('7', 'Digit7'));
    expect(keyInitOf('code.space')).toEqual(plain(' ', 'Space'));
    expect(keyInitOf('code.period')).toEqual(plain('.', 'Period'));
    expect(keyInitOf('code.enter')).toEqual(plain('Enter', 'Enter'));
    expect(keyInitOf('code.arrowleft')).toEqual(plain('ArrowLeft', 'ArrowLeft'));
    expect(keyInitOf('code.shiftright')).toEqual({ ...plain('Shift', 'ShiftRight'), shiftKey: true });
    expect(keyInitOf('code.controlleft')).toEqual({ ...plain('Control', 'ControlLeft'), ctrlKey: true });
    expect(keyInitOf('code.IntlBackslash')).toEqual(plain('Unidentified', 'IntlBackslash'));
  });

  it('throws as the key filters do for a text naming no key or a modifier that does not exist', () => {
    expect(() => keyInitOf('')).toThrow('names no key');
    expect(() => keyInitOf('hyper.a')).toThrow('"hyper" is not a modifier');
  });
});

describe('keyInitOfCharacter', () => {
  it('gives a character its physical key, Shift for a letter in uppercase, Enter for a line break', () => {
    expect(keyInitOfCharacter('b')).toEqual(plain('b', 'KeyB'));
    expect(keyInitOfCharacter('B')).toEqual({ ...plain('B', 'KeyB'), shiftKey: true });
    expect(keyInitOfCharacter(' ')).toEqual(plain(' ', 'Space'));
    expect(keyInitOfCharacter('\n')).toEqual(plain('Enter', 'Enter'));
    expect(keyInitOfCharacter('é')).toEqual(plain('é', ''));
  });
});
