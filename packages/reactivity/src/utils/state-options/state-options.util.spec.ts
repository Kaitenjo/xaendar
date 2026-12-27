import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  loadSignals();
});

const { effect } = await import('../../signals/effect/effect');
const { fromExternal } = await import('../../signals/from-external/from-external');
const { signal } = await import('../../signals/signal/signal');
const { stateOptions } = await import('./state-options.util');

describe('stateOptions', () => {
  it('gives the options without watched and unwatched as they are, creating no object', () => {
    const options = { equals: Object.is };

    expect(stateOptions(options)).toBe(options);
    expect(stateOptions(undefined)).toBeUndefined();
  });

  it('gives watched and unwatched under the symbols of the proposal too', () => {
    const [watched, unwatched] = [vi.fn(), vi.fn()];

    expect(stateOptions({ equals: Object.is, watched, unwatched })).toEqual({
      equals: Object.is, watched, unwatched, [Signal.subtle.watched]: watched, [Signal.subtle.unwatched]: unwatched
    });
    expect(stateOptions({ unwatched })).toMatchObject({ unwatched, [Signal.subtle.unwatched]: unwatched });
  });
});

describe('the signals on another implementation of the proposal, which knows the symbols alone', () => {
  beforeAll(() => {
    const { State, subtle } = Signal;
    vi.stubGlobal('Signal', {
      ...Signal,
      State: class extends State {
        constructor(value: unknown, options: ConstructorParameters<typeof State>[1] = {}) {
          super(value, { equals: options.equals, [subtle.watched]: options[subtle.watched], [subtle.unwatched]: options[subtle.unwatched] });
        }
      }
    });
  });

  afterAll(() => vi.unstubAllGlobals());

  it('call watched and unwatched of signal()', () => {
    const [watched, unwatched] = [vi.fn(), vi.fn()];
    const value = signal(0, { watched, unwatched });

    const stop = effect(() => void value());
    expect(watched).toHaveBeenCalledOnce();
    expect(unwatched).not.toHaveBeenCalled();
    stop();
    expect(unwatched).toHaveBeenCalledOnce();
  });

  it('follow a source outside of the signals while something reads them', async () => {
    let size = 'small';
    let notify: VoidFunction | undefined;
    const media = fromExternal(changed => {
      notify = changed;
      return () => notify = undefined;
    }, () => size);
    const seen = new Array<string>();

    const stop = effect(() => void seen.push(media()));
    await vi.waitFor(() => expect(notify).toBeDefined());
    size = 'large';
    notify!();
    await vi.waitFor(() => expect(seen).toEqual(['small', 'large']));
    stop();
    await vi.waitFor(() => expect(notify).toBeUndefined());
  });
});
