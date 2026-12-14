// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { _removeChildren, _removeNode, asFrameworkRemoval, isFrameworkRemoval, outsideRemoval } from './node-removal.util';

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
});
