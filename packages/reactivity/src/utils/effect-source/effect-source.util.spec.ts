import { describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _runBinding, createEffect } = await import('../../models/effect/effect');
const { resource } = await import('../../signals/resource/resource');
const { watch } = await import('../../signals/watch/watch');
const { effectSource, isTemplateEffect } = await import('./effect-source.util');

/**
 * Gives the source of the effect an owner is asked for.
 */
function sourceOfOwned(create: (owner: { effect: (fn: () => void, options?: object) => () => void }) => void): string {
  let source = '';
  create({
    effect(fn, options) {
      const effect = createEffect(fn, options);
      source = effectSource(effect);
      return () => effect.dispose();
    }
  });
  return source;
}

describe('effectSource', () => {
  it('gives the function of an effect on a line, cut when it is long', () => {
    expect(effectSource(createEffect(function sync() {
      void 0;
    }))).toMatch(/^function sync\(\) \{ .*\}$/);

    const long = Object.assign(() => undefined, { toString: () => 'x'.repeat(300) });
    expect(effectSource(createEffect(long))).toBe(`${'x'.repeat(200)}…`);
  });

  it('gives the function the application wrote for a watch and for a resource, not the one of the package', () => {
    expect(sourceOfOwned(owner => watch(() => 1, function saveDraft() { /* Nothing */ }, { owner }))).toContain('saveDraft');
    expect(sourceOfOwned(owner => resource(function productId() { return 1; }, () => 1, { owner }))).toContain('productId');
  });

  it('leaves the callback of a watch out of its hooks in production', async () => {
    vi.resetModules();
    vi.doMock('../dev-mode/dev-mode.util', () => ({ DEV_MODE: false }));
    const production = await import('../../signals/watch/watch');
    const effect = vi.fn(() => () => undefined);
    production.watch(() => 1, () => undefined, { owner: { effect } });
    vi.doUnmock('../dev-mode/dev-mode.util');
    vi.resetModules();

    expect(effect).toHaveBeenCalledExactlyOnceWith(expect.any(Function), { onCleanup: expect.any(Function) });
  });

  it('tells the bindings of the templates, whose functions are the ones of the runtime', () => {
    const state = new Signal.State(0);
    const binding = _runBinding(() => state.get(), {}) as object;

    expect(isTemplateEffect(binding)).toBe(true);
    expect(effectSource(binding)).toBe('a binding of a template');
    expect(isTemplateEffect(createEffect(() => undefined))).toBe(false);
  });
});
