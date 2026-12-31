// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { signal } = await import('@xaendar/reactivity');
const { ComponentFieldTarget } = await import('./component-field-target.model');

type Bridge = ConstructorParameters<typeof ComponentFieldTarget>[0];

/**
 * A bridge of a component, with the members the target reads.
 */
function bridgeOf(internals: Partial<ElementInternals> | null, source: (() => unknown) | null): Bridge {
  const errors = signal([{ name: 'valueMissing', message: 'Required' }]);
  return { element: document.createElement('x-field'), internals, source, errors: errors.asReadonly(), willValidate: signal(true), setCustomErrors: vi.fn(), _edited: vi.fn() } as unknown as Bridge;
}

describe('ComponentFieldTarget', () => {
  it('takes the form, the value and the errors of the component from its bridge, and gives it the custom ones', () => {
    const form = document.createElement('form');
    const states = new Set<string>();
    const bridge = bridgeOf({ form, states } as unknown as ElementInternals, () => 3);
    const target = new ComponentFieldTarget(bridge);

    expect(target.form).toBe(form);
    expect(target.value()).toBe(3);
    expect(target.ownErrors()).toEqual([{ name: 'valueMissing', message: 'Required' }]);

    target.setCustomErrors([{ name: 'noSundays', message: 'Sunday' }]);
    expect(bridge.setCustomErrors).toHaveBeenCalledWith([{ name: 'noSundays', message: 'Sunday' }]);

    target.writeState('touched', true);
    expect([...states]).toEqual(['touched']);
    target.writeState('touched', false);
    expect([...states]).toEqual([]);
    expect(() => target.reset()).not.toThrow();
    expect(bridge._edited).not.toHaveBeenCalled();
    target.edited(new Event('input'));
    expect(bridge._edited).toHaveBeenCalledOnce();
  });

  it('takes any event inside a component giving no value for a change of the user, until the reset', () => {
    const target = new ComponentFieldTarget(bridgeOf(null, null));
    expect(target.changed()).toBe(false);

    target.edited(new Event('input'));
    expect(target.changed()).toBe(true);
    target.reset();
    expect(target.changed()).toBe(false);
  });

  it('gives the form owning the component now, as its ElementInternals tell it', () => {
    const internals = { form: null as HTMLFormElement | null, states: new Set<string>() };
    const target = new ComponentFieldTarget(bridgeOf(internals as unknown as ElementInternals, null));
    expect(target.form).toBeNull();

    const form = document.createElement('form');
    internals.form = form;
    expect(target.form).toBe(form);
  });

  it('removes the custom states touched and dirty when it is destroyed, keeping the other ones', () => {
    const states = new Set<string>(['checked']);
    const target = new ComponentFieldTarget(bridgeOf({ form: null, states } as unknown as ElementInternals, () => 3));
    target.writeState('touched', true);
    target.writeState('dirty', true);

    target.destroy();

    expect([...states]).toEqual(['checked']);
  });

  it('is validated while its bridge tells the browser validates it', () => {
    const bridge = bridgeOf(null, null);
    const target = new ComponentFieldTarget(bridge);
    expect(target.willValidate()).toBe(true);

    (bridge.willValidate as ReturnType<typeof signal<boolean>>).set(false);
    expect(target.willValidate()).toBe(false);
  });

  it('has no form, value nor states where the DOM has no ElementInternals or the component gave no value', () => {
    const target = new ComponentFieldTarget(bridgeOf(null, null));

    expect(target.form).toBeNull();
    expect(target.value()).toBeUndefined();
    expect(() => target.writeState('touched', true)).not.toThrow();
    expect(() => target.destroy()).not.toThrow();
  });
});
