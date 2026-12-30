import { describe, expect, it, vi } from 'vitest';
import type { InputSignal } from '../../signals/types/input-signal.type';
import { _peekInput, takesPeek } from './input-peek.util';

/**
 * Stands for the signal of an input.
 */
const inputOf = (value: string) => vi.fn(() => value) as unknown as InputSignal<string>;

/**
 * An owner whose inputs, read through a getter as the one of `@Property`, have no signal yet.
 */
class Owner {
  /**
   * The inputs created.
   */
  public created = new Array<string>();

  public get enter(): InputSignal<string> {
    return this._read('enter');
  }

  public get leave(): InputSignal<string> {
    return this._read('leave');
  }

  /**
   * Gives the signal of an input, created unless the input is peeked at.
   */
  private _read(name: string): InputSignal<string> {
    if (takesPeek(this, name, `default of ${name}`)) {
      return undefined as unknown as InputSignal<string>;
    }

    this.created.push(name);
    return inputOf(name);
  }
}

describe('_peekInput', () => {
  it('reads the default of an input without a signal, creating none', () => {
    const owner = new Owner();

    expect(_peekInput(owner, 'enter')).toBe('default of enter');
    expect(_peekInput(owner, 'leave')).toBe('default of leave');
    expect(owner.created).toEqual([]);

    // Peeked at no longer, it is created when it is read
    expect(owner.enter()).toBe('enter');
    expect(owner.created).toEqual(['enter']);
  });

  it('reads the value of an input with a signal', () => {
    expect(_peekInput({ enter: inputOf('fade') }, 'enter')).toBe('fade');
  });

  it('peeks at no other input the getter reads, of the same owner or of another one', () => {
    const other = new Owner();
    const owner = new class extends Owner {
      public override get enter(): InputSignal<string> {
        return inputOf(`${other.enter()} ${this.leave()}`);
      }
    }();

    expect(_peekInput(owner, 'enter')).toBe('enter leave');
  });
});
