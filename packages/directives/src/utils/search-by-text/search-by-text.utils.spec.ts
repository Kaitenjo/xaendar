// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RovingFocus } from '../../models/roving-focus/roving-focus.model';
import { ROW_LISTS } from '../row-list/row-list.utils';
import { isTypedText, searchByText } from './search-by-text.utils';

/**
 * The groups of the tests, stopped after each one.
 */
const groups = new Array<RovingFocus>();

/**
 * When the last character was typed: each test starts long after the one before, as the characters outlive it.
 */
let now = 0;

/**
 * Makes a group of a list holding the HTML given.
 */
function createGroup(html: string) {
  const list = document.body.appendChild(document.createElement('ul'));
  list.innerHTML = html;
  const group = new RovingFocus(list, { items: 'li', orientation: 'vertical', wrap: true });
  groups.push(group);
  return { group, list };
}

/**
 * Types a character on the element holding the focus, `after` milliseconds after the one before.
 */
function type(group: RovingFocus, key: string, after = 100, target: Element = document.activeElement!) {
  now += after;
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  Object.defineProperties(event, { target: { value: target }, timeStamp: { value: now } });
  const stop = vi.spyOn(event, 'stopPropagation');
  searchByText(event, group);
  return { isTaken: event.defaultPrevented, isStopped: stop.mock.calls.length > 0 };
}

/**
 * Types characters, one after the other, in a new search.
 */
const write = (group: RovingFocus, text: string) => [...text].forEach((key, index) => type(group, key, index ? 100 : 1000));

/**
 * The text of the item holding the focus.
 */
const focused = () => document.activeElement!.textContent;

const MENU = '<li>Copy</li><li>Cut</li><li> New\n  file </li><li>New folder</li><li>Undo</li><li>Éclair</li>';

describe('isTypedText', () => {
  it('is a character, pressed without modifiers and outside the text fields', () => {
    const isTyped = (init: KeyboardEventInit, tag = 'li', change: (element: HTMLElement) => void = () => undefined) => {
      const element = document.body.appendChild(document.createElement(tag));
      change(element);
      let result: boolean | undefined;
      element.addEventListener('keydown', event => result = isTypedText(event));
      element.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }));
      return result;
    };

    expect(['c', 'É', ' ', '1', '\u{1F600}'].map(key => isTyped({ key }))).toEqual([true, true, true, true, true]);
    expect(['Enter', 'F1', 'Dead'].map(key => isTyped({ key }))).toEqual([false, false, false]);
    expect([{ ctrlKey: true }, { altKey: true }, { metaKey: true }, { isComposing: true }].map(init => isTyped({ key: 'c', ...init }))).toEqual([false, false, false, false]);
    expect(isTyped({ key: 'C', shiftKey: true })).toBe(true);
    expect(['input', 'textarea', 'select'].map(tag => isTyped({ key: 'c' }, tag))).toEqual([false, false, false]);
    expect(isTyped({ key: 'c' }, 'p', element => Object.defineProperty(element, 'isContentEditable', { value: true }))).toBe(false);
    expect(isTyped({ key: 'c' }, 'li', element => element.addEventListener('keydown', event => event.preventDefault()))).toBe(false);
  });
});

describe('searchByText', () => {
  afterEach(() => {
    now += 1000;
    groups.splice(0).forEach(group => group.destroy());
    document.body.replaceChildren();
  });

  it('goes through the items starting with the same character, from the one after the active one', () => {
    const { group, list } = createGroup(MENU);
    (list.children[0] as HTMLElement).focus();

    expect(type(group, 'c')).toEqual({ isTaken: true, isStopped: false });
    expect(focused()).toBe('Cut');
    expect(group.active).toBe(list.children[1]);
    type(group, 'C');
    expect(focused()).toBe('Copy');
    type(group, 'c');
    expect(focused()).toBe('Cut');
  });

  it('looks for the characters typed together, starting again after a pause', () => {
    const { group, list } = createGroup(MENU);
    (list.children[0] as HTMLElement).focus();

    write(group, 'co');
    expect(focused()).toBe('Copy');
    write(group, 'new fo');
    expect(focused()).toBe('New folder');
    type(group, 'u', 501);
    expect(focused()).toBe('Undo');
    type(group, 'n', 500);
    expect(focused()).toBe('Undo');
  });

  it('ignores the case, the accents and the white space around the lines, and reads the aria-label first', () => {
    const { group, list } = createGroup(MENU + '<li aria-label="Zoom in">+</li>');
    (list.children[0] as HTMLElement).focus();

    write(group, 'e');
    expect(focused()).toBe('Éclair');
    write(group, 'NEW FI');
    expect(document.activeElement).toBe(list.children[2]);
    write(group, 'z');
    expect(focused()).toBe('+');
    write(group, '+');
    expect(focused()).toBe('+');
  });

  it('leaves out what a screen reader does not read, and compares the accents however they are written', () => {
    const { group, list } = createGroup('<li>Undo</li><li><i aria-hidden="true">content_cut</i><!-- icon --> Cut <b>all</b></li><li>Content</li><li>E\u0301clair</li><li>Economy</li>');
    (list.children[0] as HTMLElement).focus();

    write(group, 'cut a');
    expect(document.activeElement).toBe(list.children[1]);
    write(group, 'con');
    expect(focused()).toBe('Content');
    write(group, '\u00e9c');
    expect(document.activeElement).toBe(list.children[3]);
  });

  it('starts a search of its own in each group', () => {
    const { group, list } = createGroup(MENU);
    const other = createGroup('<li>Open</li><li>Save</li>');
    (list.children[0] as HTMLElement).focus();
    type(group, 'n', 1000);

    (other.list.children[0] as HTMLElement).focus();
    type(other.group, 's');
    expect(focused()).toBe('Save');
  });

  it('takes a character found nowhere, and a space only once a search started', () => {
    const { group, list } = createGroup(MENU);
    (list.children[0] as HTMLElement).focus();

    expect(type(group, ' ', 1000)).toEqual({ isTaken: false, isStopped: false });
    expect(type(group, 'x')).toEqual({ isTaken: true, isStopped: false });
    expect(focused()).toBe('Copy');
    write(group, 'new');
    expect(type(group, ' ')).toEqual({ isTaken: true, isStopped: true });
    expect(type(group, ' ', 501)).toEqual({ isTaken: false, isStopped: false });
  });

  it('skips the items disabled, going on from the one disabled while it holds the focus', () => {
    const { group, list } = createGroup('<li>Cut</li><li>Copy</li><li aria-disabled="true">Crop</li><li>Clear</li>');
    (list.children[1] as HTMLElement).focus();
    type(group, 'c');
    expect(focused()).toBe('Clear');

    (list.children[1] as HTMLElement).focus();
    list.children[1].setAttribute('aria-disabled', 'true');
    write(group, 'c');
    expect(focused()).toBe('Clear');
  });

  it('leaves alone what is no item of the group', () => {
    const { group, list } = createGroup('<li>Cut <b tabindex="0">more</b></li><li>Copy</li>');
    (list.querySelector('b') as HTMLElement).focus();

    expect(type(group, 'c').isTaken).toBe(false);
    expect(type(group, 'c', 0, list).isTaken).toBe(false);
  });

  it('has the long list of an item search its rows, and searches the ones rendered when it does not', () => {
    const { group, list } = createGroup(MENU);
    const search = vi.fn(() => true);
    ROW_LISTS.set(list, { keep: vi.fn(), reach: vi.fn(() => false), resume: vi.fn(), search });
    (list.children[0] as HTMLElement).focus();

    expect(type(group, 'n').isTaken).toBe(true);
    expect(focused()).toBe('Copy');
    expect(search).toHaveBeenLastCalledWith(group, list.children[0], 1, expect.any(Function));
    type(group, 'e');
    expect(search).toHaveBeenLastCalledWith(group, list.children[0], 0, expect.any(Function));

    // The list holds the focus of a row gone out of view
    search.mockReturnValue(false);
    expect(type(group, 'c', 1000, list).isTaken).toBe(true);
    expect(focused()).toBe('Copy');
    type(group, 'u', 1000, list);
    expect(focused()).toBe('Undo');
  });
});
