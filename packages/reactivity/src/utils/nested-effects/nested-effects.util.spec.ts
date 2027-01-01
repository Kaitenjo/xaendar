import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { _runBinding, createEffect, trackCreation } = await import('../../models/effect/effect');
const { effect } = await import('../../signals/effect/effect');
const { resource } = await import('../../signals/resource/resource');
const { signal } = await import('../../signals/signal/signal');
const { untracked } = await import('../../signals/untracked');
const { watch } = await import('../../signals/watch/watch');

/**
 * Waits for the effects queued.
 */
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

/**
 * Creates an owner of effects, as a component is.
 */
function createOwner() {
  const owner = {
    effects: new Array<ReturnType<typeof createEffect>>(),
    effect(fn: () => void) {
      const created = createEffect(fn);
      trackCreation(created, owner);
      owner.effects.push(created);
      return () => created.dispose();
    }
  };
  return owner;
}

describe('the warning on the effects each run of another one creates', () => {
  const room = signal(0);
  const message = signal(0);
  let warn: MockInstance<typeof console.warn>;

  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * Runs four times more what `create` starts, then stops it.
   */
  async function rerun(create: () => () => void): Promise<void> {
    const stop = create();
    for (let i = 0; i < 4; i++) {
      room.set(room() + 1);
      await flush();
    }

    stop();
  }

  it('is given once, with the source of the outer one, for an effect created in another one', async () => {
    await rerun(() => effect(function joinRoom() {
      room();
      effect(() => { message(); });
    }));

    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).toMatch(/^Xaendar: each run of this effect creates another effect.*\nfunction joinRoom\(\)/);
  });

  it('is given for one created untracked, in a watch, by a resource, or by an owner that stays', async () => {
    const owner = createOwner();
    await rerun(() => effect(() => {
      room();
      untracked(() => effect(() => { message(); }));
    }));
    expect(warn).toHaveBeenCalledTimes(1);

    await rerun(() => watch(room, () => { effect(() => { message(); }); }, { owner }));
    expect(warn).toHaveBeenCalledTimes(2);

    await rerun(() => effect(() => {
      room();
      resource(() => 1, () => 1, { owner });
    }));
    expect(warn).toHaveBeenCalledTimes(3);

    await rerun(() => owner.effect(() => {
      room();
      owner.effect(() => { message(); });
    }));
    expect(warn).toHaveBeenCalledTimes(4);
  });

  it('is not given when the inner one is stopped before the next one is left, nor when it is created once', async () => {
    let last: (() => void) | undefined;
    let service: (() => void) | undefined;
    await rerun(() => watch(room, (_value, _previous, onCleanup) => onCleanup(effect(() => { message(); })), { owner: createOwner() }));
    await rerun(() => effect(() => {
      room();
      last?.();
      last = effect(() => { message(); });
    }));
    await rerun(() => effect(() => {
      room();
      service ??= effect(() => { message(); });
    }));

    expect(warn).not.toHaveBeenCalled();
  });

  it('is not given for the effects of different services, each created by the run injecting it first', async () => {
    const services = [
      () => effect(() => { message(); }),
      () => effect(() => { String(message()); }),
      () => watch(message, () => undefined, { owner: createOwner() }),
      () => effect(() => { Number(message()); })
    ];
    await rerun(() => effect(() => {
      room();
      services.pop()?.();
    }));

    expect(warn).not.toHaveBeenCalled();
  });

  it('is not given for the effects of the components each run creates, nor for the ones suspended', async () => {
    await rerun(() => effect(() => {
      room();
      createOwner().effect(() => { message(); });
    }));

    const owner = createOwner();
    await rerun(() => effect(() => {
      room();
      owner.effects.forEach(created => created.suspend());
      owner.effect(() => { message(); });
    }));

    expect(warn).not.toHaveBeenCalled();
  });

  it('is not given for what a binding of a template creates, nor outside of a run, nor for the disposer of a server', async () => {
    const binding = _runBinding(() => {
      room();
      effect(() => { message(); });
    }, {}) as ReturnType<typeof createEffect>;
    await rerun(() => () => binding.dispose());

    const owner = createOwner();
    owner.effect(() => undefined);
    owner.effect(() => undefined);
    await rerun(() => effect(() => {
      room();
      trackCreation(() => undefined, undefined);
    }));

    expect(warn).not.toHaveBeenCalled();
  });

  it('is given too for effects kept on purpose, one for each item: nothing tells them from the mistake', async () => {
    const kept = new Map<number, () => void>();
    await rerun(() => effect(() => {
      kept.set(room(), effect(() => { message(); }));
    }));

    expect(warn).toHaveBeenCalledOnce();
  });

  it('holds neither a disposed outer effect nor the ones it created', async () => {
    setFlagsFromString('--expose-gc');
    const collect = runInNewContext('gc') as () => void;
    const references = (() => {
      let inner: ReturnType<typeof createEffect> | undefined;
      const outer = createEffect(() => {
        inner = createEffect(() => undefined);
        trackCreation(inner, undefined);
      });
      inner!.dispose();
      outer.dispose();
      return [new WeakRef(outer), new WeakRef(inner!)];
    })();
    await flush();
    collect();

    expect(references.map(reference => reference.deref())).toEqual([undefined, undefined]);
  });
});
