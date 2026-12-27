import { loadSignals } from '@xaendar/signals';
import { describe, expect, it, vi } from 'vitest';
import { effect } from '../effect/effect';
import { signal } from '../signal/signal';
import { fromObservable } from './from-observable';

loadSignals();

/**
 * Lets the queued microtasks run.
 */
const settled = (): Promise<void> => new Promise(resolve => setTimeout(resolve));

/**
 * What an observable tells of its values and of its error.
 */
type TestObserver = { next(value: number): void; error(error: unknown): void };

/**
 * An observable as the ones of RxJS, giving its value at each subscription as a `BehaviorSubject` does.
 */
function createSubject(value: number) {
  const observers = new Set<TestObserver>();
  return {
    observers,
    next: (next: number) => observers.forEach(observer => observer.next(value = next)),
    error: (error: unknown) => observers.forEach(observer => observer.error(error)),
    subscribe(observer: TestObserver) {
      observers.add(observer);
      observer.next(value);
      return { unsubscribe: () => { observers.delete(observer); } };
    }
  };
}

/**
 * Records what a signal gives, its errors included.
 */
function record(read: () => unknown): { values: unknown[], dispose: () => void } {
  const values: unknown[] = [];
  const dispose = effect(() => {
    try {
      values.push(read());
    } catch (error) {
      values.push(error);
    }
  });
  return { values, dispose };
}

describe('fromObservable', () => {
  it('subscribes while something reads it, and keeps the last value', async () => {
    const subject = createSubject(1);
    const value = fromObservable(subject, { initial: 0 });
    expect(value()).toBe(0);
    expect(subject.observers.size).toBe(0);

    const { values, dispose } = record(value);
    await settled();
    subject.next(2);
    await settled();
    expect(values).toEqual([0, 1, 2]);

    dispose();
    await settled();
    expect(subject.observers.size).toBe(0);
    expect(value()).toBe(2);
  });

  it('is undefined until the first value, and throws the error', async () => {
    const error = new Error('closed');
    const subject = createSubject(1);
    const { values, dispose } = record(fromObservable(subject));
    await settled();
    subject.error(error);
    await settled();
    expect(values).toEqual([undefined, 1, error]);
    dispose();
    await settled();
  });

  it('follows the observable a function gives, unsubscribing the previous one', async () => {
    const first = createSubject(1);
    const second = createSubject(2);
    const room = signal(0);
    const { values, dispose } = record(fromObservable(() => [undefined, first, second][room()]));
    await settled();
    room.set(1);
    await settled();
    const [late] = first.observers;
    room.set(2);
    await settled();
    expect(first.observers.size).toBe(0);
    // An observable giving more once unsubscribed
    late.next(9);
    late.error(new Error('late'));
    room.set(0);
    await settled();
    expect(second.observers.size).toBe(0);
    expect(values).toEqual([undefined, 1, 2, undefined]);
    dispose();
  });

  it('goes back to its initial value, the error forgotten, until another observable gives its own', async () => {
    const error = new Error('closed');
    const failing = { subscribe: (observer: TestObserver) => void observer.error(error) };
    const quiet = { subscribe: (_observer: TestObserver) => {} };
    const room = signal(0);
    const { values, dispose } = record(fromObservable(() => [createSubject(1), quiet, failing, undefined, failing, createSubject(2)][room()], { initial: 0 }));
    for (let i = 0; i < 6; i++) {
      room.set(i);
      await settled();
    }

    expect(values).toEqual([0, 1, 0, error, 0, error, 2]);
    dispose();
  });

  it('goes back to its initial value when the observable changed while nothing read it', async () => {
    const general = createSubject(1);
    const quiet = { subscribe: vi.fn() };
    const room = signal('general');
    const value = fromObservable(() => room() === 'general' ? general : quiet, { initial: 0 });
    const first = record(value);
    await settled();
    first.dispose();
    await settled();
    room.set('quiet');
    await settled();
    expect(value()).toBe(1);
    expect(quiet.subscribe).not.toHaveBeenCalled();

    const second = record(value);
    await settled();
    expect(second.values).toEqual([1, 0]);
    expect(quiet.subscribe).toHaveBeenCalledOnce();

    room.set('general');
    await settled();
    expect(second.values).toEqual([1, 0, 1]);
    second.dispose();
    await settled();
    expect(general.observers.size).toBe(0);
  });

  it('keeps the last value once nothing reads it, until the next one after it is read again', async () => {
    const subject = createSubject(1);
    const value = fromObservable(() => ({ subscribe: (observer: TestObserver) => void subject.observers.add(observer) }), { initial: 0 });
    const first = record(value);
    await settled();
    subject.next(1);
    first.dispose();
    await settled();
    const second = record(value);
    await settled();
    subject.next(2);
    await settled();
    expect(second.values).toEqual([1, 2]);
    second.dispose();
  });

  it('gives the error thrown by the function', async () => {
    const error = new Error('no room');
    const { values, dispose } = record(fromObservable((): undefined => { throw error; }));
    await settled();
    expect(values).toEqual([undefined, error]);
    dispose();
  });

  it('stops an observable of the browser by its signal, and one returning a function by calling it', async () => {
    let abortSignal!: AbortSignal;
    const native = record(fromObservable({
      subscribe(observer: { next(value: string): void }, options: { signal: AbortSignal }): void {
        ({ signal: abortSignal } = options);
        observer.next('native');
      }
    }));
    const unsubscribe = vi.fn();
    const other = record(fromObservable({ subscribe: (_observer: { next(value: string): void }) => unsubscribe }));
    await settled();
    expect(native.values).toEqual([undefined, 'native']);
    expect(abortSignal.aborted).toBe(false);

    native.dispose();
    other.dispose();
    await settled();
    expect(abortSignal.aborted).toBe(true);
    expect(unsubscribe).toHaveBeenCalledOnce();
  });
});
