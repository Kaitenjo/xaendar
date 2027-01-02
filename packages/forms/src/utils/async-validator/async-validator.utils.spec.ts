// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { CustomElement, WebComponent, _defineRender, _renderDirectiveElement, _scope, _setReactiveInput } = await import('@xaendar/core');
const { createFixture, destroyFixtures, getDirective } = await import('@xaendar/core/testing');
const { computed, _createEffect, signal } = await import('@xaendar/reactivity');
const { asyncValidator } = await import('./async-validator.utils');
const { minLength } = await import('../validators/validators.utils');
const { findFormErrors } = await import('../form-field/form-field.utils');
const { FormFieldDirective } = await import('../../directives/form-field/form-field.directive');

type Validator = ReturnType<typeof asyncValidator>;

/**
 * Lets the time pass, and the effects run.
 */
const wait = (time = 0) => vi.advanceTimersByTimeAsync(time);

/**
 * A check whose answers the spec gives, with the values asked and the signals received.
 */
function checker() {
  const calls = new Array<{ value: unknown, signal: AbortSignal } & PromiseWithResolvers<Record<string, string> | undefined>>();
  const check = (value: unknown, signal: AbortSignal) => {
    const call = { value, signal, ...Promise.withResolvers<Record<string, string> | undefined>() };
    calls.push(call);
    return call.promise;
  };
  return { calls, check, values: () => calls.map(call => call.value) };
}

/**
 * Follows the errors of a value as the directives do: a computed signal read by an effect.
 */
function field<Value>(validators: readonly Validator[], initial: Value) {
  const value = signal(initial);
  const errors = computed(() => findFormErrors(validators, value()));
  const effect = _createEffect(() => void errors());
  return { value, effect, names: () => errors().map(error => error.name) };
}

const effects = new Array<{ dispose(): void }>();

/**
 * {@link field}, stopped after the spec.
 */
function follow<Value>(validators: readonly Validator[], initial: Value) {
  const followed = field(validators, initial);
  effects.push(followed.effect);
  return followed;
}

describe('asyncValidator', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    effects.splice(0).forEach(effect => effect.dispose());
    destroyFixtures();
    vi.useRealTimers();
  });

  it('is pending until the check answers, asked once the value stays the same for the delay', async () => {
    const { calls, check, values } = checker();
    const validator = asyncValidator(check);
    const { value, names } = follow([validator], 'a');
    expect(validator('a')).toEqual({ pending: 'Checking…' });
    await wait(200);
    value.set('ad');
    await wait(299);
    expect([values(), names()]).toEqual([[], ['pending']]);

    await wait(1);
    expect([values(), names()]).toEqual([['ad'], ['pending']]);
    calls[0].resolve({ taken: 'Taken.' });
    await wait();
    expect([names(), calls[0].signal.aborted]).toEqual([['taken'], false]);

    value.set('ada');
    expect(names()).toEqual(['pending']);
    await wait(300);
    calls[1].resolve(undefined);
    await wait(1000);
    expect([values(), names()]).toEqual([['ad', 'ada'], []]);
  });

  it('takes the delay and the message of the options', async () => {
    const { check, values } = checker();
    const validator = asyncValidator(check, { delay: 0, message: 'Un momento…' });
    follow([validator], 'ada');
    await wait(1);
    expect([values(), validator('ada')]).toEqual([['ada'], { pending: 'Un momento…' }]);
  });

  it('aborts the check of the value before, whose answer or failure no longer matters', async () => {
    const { calls, check } = checker();
    const { value, names } = follow([asyncValidator(check)], 'a');
    await wait(300);
    value.set('b');
    await wait(300);
    expect(calls.map(call => call.signal.aborted)).toEqual([true, false]);
    calls[0].reject(new DOMException('Aborted', 'AbortError'));
    await wait();
    expect(names()).toEqual(['pending']);

    value.set('c');
    await wait(300);
    calls[1].resolve({ taken: 'Taken.' });
    await wait();
    expect(names()).toEqual(['pending']);
  });

  it('asks nothing of an empty value, nor of one a validator before it refuses', async () => {
    const { check, values } = checker();
    const { value, names } = follow([minLength(3), asyncValidator(check)], '');
    await wait(300);
    expect([values(), names()]).toEqual([[], []]);
    value.set('ad');
    await wait(300);
    expect([values(), names()]).toEqual([[], ['tooShort']]);
    value.set('ada');
    await wait(300);
    expect([values(), names()]).toEqual([['ada'], ['pending']]);
  });

  it('lets the value pass when the check fails, with the error among the unhandled ones of the page', async () => {
    const { calls, check } = checker();
    const unhandled = vi.fn();
    const listeners = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection').on('unhandledRejection', unhandled);
    try {
      const { names } = follow([asyncValidator(check)], 'ada');
      await wait(300);
      const error = new Error('The server does not answer');
      calls[0].reject(error);
      await wait();
      vi.useRealTimers();
      await new Promise(resolve => setTimeout(resolve));
      expect([names(), unhandled.mock.calls.map(call => call[0])]).toEqual([[], [error]]);
    } finally {
      process.removeAllListeners('unhandledRejection');
      listeners.forEach(listener => process.on('unhandledRejection', listener));
    }
  });

  it('asks once for a list given in a new array each time, and again once an item changes', async () => {
    const { calls, check, values } = checker();
    const { value, names } = follow([asyncValidator(check)], ['a', 'b']);
    await wait(300);
    value.set(['a', 'b']);
    await wait(300);
    expect(values()).toEqual([['a', 'b']]);
    calls[0].resolve(undefined);
    await wait(1000);
    expect([values().length, names()]).toEqual([1, []]);

    value.set(['a', 'c']);
    await wait(300);
    value.set(['a']);
    await wait(300);
    expect(values()).toEqual([['a', 'b'], ['a', 'c'], ['a']]);
  });

  it('checks the values of several fields sharing it apart, and the one they both hold once', async () => {
    const { calls, check, values } = checker();
    const validators = [asyncValidator(check)];
    const first = follow(validators, 'ada');
    const second = follow(validators, 'grace');
    const third = follow(validators, 'ada');
    await wait(300);
    expect(values()).toEqual(['ada', 'grace']);
    calls[0].resolve({ taken: 'Taken.' });
    calls[1].resolve(undefined);
    await wait(1000);
    expect([values().length, first.names(), second.names(), third.names()]).toEqual([2, ['taken'], [], ['taken']]);
  });

  it('aborts the check once nothing follows the field, and asks again only for a value without an answer once it is back', async () => {
    const { calls, check, values } = checker();
    const { effect, names } = follow([asyncValidator(check)], 'ada');
    await wait(300);
    effect.suspend();
    await wait(300);
    expect(calls[0].signal.aborted).toBe(true);
    effect.resume();
    await wait(300);
    expect([values(), names()]).toEqual([['ada', 'ada'], ['pending']]);
    calls[1].resolve({ taken: 'Taken.' });
    await wait();
    effect.suspend();
    await wait();
    effect.resume();
    await wait(300);
    expect([values().length, names()]).toEqual([2, ['taken']]);
  });

  it('keeps an answer no field reads until another value is asked, as the one of a field disabled for a while', async () => {
    const { calls, check, values } = checker();
    const validator = asyncValidator(check);
    const first = follow([validator], 'ada');
    await wait(300);
    calls[0].resolve({ taken: 'Taken.' });
    await wait();
    first.value.set('');
    await wait();
    first.value.set('ada');
    expect(first.names()).toEqual(['taken']);
    await wait(300);
    expect(values()).toEqual(['ada']);

    first.value.set('');
    await wait();
    first.value.set('grace');
    await wait(300);
    first.value.set('ada');
    await wait(300);
    expect(values()).toEqual(['ada', 'grace', 'ada']);
  });

  it('asks again after a check that failed', async () => {
    const { calls, check, values } = checker();
    const unhandled = vi.fn();
    const listeners = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection').on('unhandledRejection', unhandled);
    try {
      const { value } = follow([asyncValidator(check)], 'ada');
      await wait(300);
      calls[0].reject(new Error('The server does not answer'));
      await wait();
      value.set('');
      await wait();
      value.set('ada');
      await wait(300);
      expect(values()).toEqual(['ada', 'ada']);
      vi.useRealTimers();
      await new Promise(resolve => setTimeout(resolve));
      expect(unhandled).toHaveBeenCalledOnce();
    } finally {
      process.removeAllListeners('unhandledRejection');
      listeners.forEach(listener => process.on('unhandledRejection', listener));
    }
  });

  it('keeps a field with the directive invalid until the answer, asking nothing while its own constraints fail', async () => {
    const { calls, check, values } = checker();
    const validators = [asyncValidator(check)];
    @WebComponent({ selector: 'x-async-field', templateUrl: './x.html' })
    class AsyncField extends CustomElement {}
    _defineRender(AsyncField, function (this: InstanceType<typeof CustomElement>, nodeStrategy?: unknown) {
      const context = _scope(null, { size: 5, nodes: 5 } as never, nodeStrategy as never, this);
      _renderDirectiveElement(this.shadowRoot! as unknown as Element, context, null, {
        tagName: 'input',
        statics: ['type', 'email'],
        directives: [{ selector: FormFieldDirective, attributes: [{ name: 'validators', value: () => validators, setter: _setReactiveInput }] }]
      } as never);
      return context;
    });
    const fixture = createFixture(AsyncField);
    const input = fixture.query<HTMLInputElement>('input')!;
    const control = getDirective(input, FormFieldDirective)!;
    const type = (text: string) => {
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };

    type('ada');
    await wait(300);
    expect([values(), control.valid()]).toEqual([[], false]);
    type('ada@example.com');
    expect([control.errors(), input.checkValidity()]).toEqual([[{ name: 'pending', message: 'Checking…' }], false]);
    await wait(300);
    calls[0].resolve(undefined);
    await wait();
    expect([values(), control.valid(), input.checkValidity()]).toEqual([['ada@example.com'], true, true]);

    type('grace@example.com');
    await wait(300);
    fixture.element.remove();
    await wait();
    expect(calls[1].signal.aborted).toBe(true);
  });
});
