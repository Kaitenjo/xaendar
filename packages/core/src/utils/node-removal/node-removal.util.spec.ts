// @vitest-environment happy-dom
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { _EXTERNAL_REMOVALS_KEY } from '../../costants';
import { _moveNode, _removeChildren, _removeNode, asFrameworkRemoval, isFrameworkMove, isFrameworkRemoval, outsideRemoval } from './node-removal.util';

describe('node move', () => {
  /**
   * Creates an element of the document, removed at the end of the spec.
   */
  function createParent(): HTMLElement {
    const parent = document.body.appendChild(document.createElement('div'));
    onTestFinished(() => parent.remove());
    return parent;
  }

  it('moves a node with moveBefore where the browser has it, telling a move of the framework meanwhile, and only then', () => {
    const parent = createParent();
    const [first, last] = [parent.appendChild(document.createElement('p')), parent.appendChild(document.createElement('b'))];
    const moveBefore = vi.fn(() => expect(isFrameworkMove()).toBe(true));
    Object.assign(parent, { moveBefore });

    _moveNode(parent, last, first);

    expect(moveBefore).toHaveBeenCalledExactlyOnceWith(last, first);
    expect(isFrameworkMove()).toBe(false);
  });

  it('inserts a node out of the document, going out of it, or of another one, which moveBefore refuses, without telling a move of the framework', () => {
    const [parent, outside] = [createParent(), document.createElement('div')];
    const moveBefore = vi.fn();
    const moves = new Array<boolean>();
    for (const element of [parent, outside]) {
      Object.assign(element, { moveBefore, insertBefore: (node: Node, reference: Node | null) => {
        moves.push(isFrameworkMove());
        return Node.prototype.insertBefore.call(element, node, reference);
      } });
    }

    const [child, last] = [document.createElement('p'), parent.appendChild(document.createElement('b'))];

    _moveNode(parent, child, last);
    expect(child.nextSibling).toBe(last);

    _moveNode(outside, child, null);
    expect(child.parentNode).toBe(outside);

    // As the one of a picture-in-picture window, which is connected
    const foreign = document.implementation.createHTMLDocument().body.appendChild(document.createElement('i'));
    expect(foreign.isConnected).toBe(true);
    _moveNode(parent, foreign, last);
    expect(foreign.nextSibling).toBe(last);
    expect(moveBefore).not.toHaveBeenCalled();
    expect(moves).toEqual([false, false, false]);
  });

  it('inserts a node into a form, and a form out of the document, whatever the names of their fields', () => {
    const [form, taken] = [createParent().appendChild(document.createElement('form')), document.createElement('form')];
    for (const element of [form, taken]) {
      for (const name of ['isConnected', 'ownerDocument', 'insertBefore', 'moveBefore']) {
        Object.defineProperty(element, name, { configurable: true, value: document.createElement('input') });
      }
    }

    const last = form.appendChild(document.createElement('b'));
    const child = document.createElement('p');
    _moveNode(form, child, last);
    expect(child.nextSibling).toBe(last);
    _moveNode(form, child, null);
    expect(last.nextSibling).toBe(child);

    const moveBefore = vi.fn();
    const parent = Object.assign(createParent(), { moveBefore });
    _moveNode(parent, taken, null);
    expect(taken.parentNode).toBe(parent);
    expect(moveBefore).not.toHaveBeenCalled();
  });

  it('inserts a node an element holds into a shadow root itself, where moveBefore crashes Chromium, telling a move of the framework', () => {
    const root = createParent().attachShadow({ mode: 'open' });
    const other = createParent().attachShadow({ mode: 'open' });
    const holder = root.appendChild(document.createElement('div'));
    const child = holder.appendChild(document.createElement('input'));
    const moveBefore = vi.fn();
    const insertBefore = vi.fn((node: Node, reference: Node | null) => {
      expect(isFrameworkMove()).toBe(true);
      return Node.prototype.insertBefore.call(root, node, reference);
    });
    Object.assign(root, { moveBefore, insertBefore });
    Object.assign(holder, { moveBefore });
    Object.assign(other, { moveBefore });

    _moveNode(root, child, holder);
    expect(child.nextSibling).toBe(holder);
    expect(insertBefore).toHaveBeenCalledOnce();
    expect(moveBefore).not.toHaveBeenCalled();

    // Within the shadow root, out of it and to another one it keeps the state of the node
    _moveNode(root, child, null);
    _moveNode(holder, child, null);
    _moveNode(other, holder, null);
    expect(moveBefore.mock.calls).toEqual([[child, null], [child, null], [holder, null]]);
    expect(insertBefore).toHaveBeenCalledOnce();
  });

  it('moves a node with insertBefore where the browser has no moveBefore', () => {
    const parent = createParent();
    const [first, last] = [parent.appendChild(document.createElement('p')), parent.appendChild(document.createElement('b'))];

    _moveNode(parent, first, null);

    expect(Array.from(parent.children)).toEqual([last, first]);
  });

  it('goes on with the move holding another one, and ends when the browser throws', () => {
    const parent = createParent();
    const child = parent.appendChild(document.createElement('p'));
    Object.assign(parent, { moveBefore: () => {
      expect(() => _moveNode(child, parent, null)).toThrow();
      expect(isFrameworkMove()).toBe(true);
    } });

    _moveNode(parent, child, null);

    expect(isFrameworkMove()).toBe(false);
  });
});

describe('node removal', () => {
  it('tells a removal of the framework while it removes a node, and only then', () => {
    const parent = document.createElement('div');
    const child = parent.appendChild(document.createElement('p'));
    const removing = vi.spyOn(parent, 'removeChild').mockImplementation(node => {
      expect(isFrameworkRemoval()).toBe(true);
      return node;
    });

    _removeNode(parent, child);

    expect(removing).toHaveBeenCalledExactlyOnceWith(child);
    expect(isFrameworkRemoval()).toBe(false);
  });

  it('empties a node as a removal of the framework', () => {
    const parent = document.createElement('div');
    parent.append(document.createElement('p'), document.createElement('b'));
    const replacing = vi.spyOn(parent, 'replaceChildren').mockImplementation(() => {
      expect(isFrameworkRemoval()).toBe(true);
    });

    _removeChildren(parent);

    expect(replacing).toHaveBeenCalledOnce();
    expect(isFrameworkRemoval()).toBe(false);
  });

  it('ends the removal when the node throws', () => {
    const parent = document.createElement('div');

    expect(() => _removeNode(parent, document.createElement('p'))).toThrow();
    expect(() => _removeChildren({ replaceChildren: () => { throw new Error('replace'); } } as unknown as Element)).toThrow('replace');
    expect(() => asFrameworkRemoval(() => { throw new Error('run'); }, undefined)).toThrow('run');
    expect(isFrameworkRemoval()).toBe(false);
  });

  it('runs code as a removal of the framework, with its argument', () => {
    const run = vi.fn(() => expect(isFrameworkRemoval()).toBe(true));

    asFrameworkRemoval(run, 1);

    expect(run).toHaveBeenCalledExactlyOnceWith(1);
    expect(isFrameworkRemoval()).toBe(false);
  });

  it('runs code of the application as outside of a removal, which goes on once it is over, also when it throws', () => {
    const inside = vi.fn(() => expect(isFrameworkRemoval()).toBe(false));

    asFrameworkRemoval(() => {
      outsideRemoval(inside, 'a');
      expect(isFrameworkRemoval()).toBe(true);
      expect(() => outsideRemoval(() => { throw new Error('code'); }, undefined)).toThrow('code');
      expect(isFrameworkRemoval()).toBe(true);
    }, undefined);

    expect(inside).toHaveBeenCalledExactlyOnceWith('a');
  });

  it('tells a removal of a library counting its removals on globalThis, as a removal of the framework', () => {
    const host = globalThis as { [_EXTERNAL_REMOVALS_KEY]?: number };
    expect(_EXTERNAL_REMOVALS_KEY).toBe(Symbol.for('xaendar.removals'));
    host[_EXTERNAL_REMOVALS_KEY] = 1;
    try {
      expect(isFrameworkRemoval()).toBe(true);
      const inside = vi.fn(() => expect(isFrameworkRemoval()).toBe(false));
      outsideRemoval(inside, undefined);
      expect(inside).toHaveBeenCalledOnce();
      expect(host[_EXTERNAL_REMOVALS_KEY]).toBe(1);
      host[_EXTERNAL_REMOVALS_KEY] = 0;
      expect(isFrameworkRemoval()).toBe(false);
    } finally {
      delete host[_EXTERNAL_REMOVALS_KEY];
    }
  });
});
