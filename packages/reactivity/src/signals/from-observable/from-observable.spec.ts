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
    expect(values).toEqual([undefined, 1, 2]);
    dispose();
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
