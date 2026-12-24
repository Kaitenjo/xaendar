import { afterEach, describe, expect, it } from 'vitest';
import { getReactivityHost, setReactivityHost } from './reactivity-host.util';

describe('reactivity host', () => {
  afterEach(() => setReactivityHost(undefined));

  it('is none until one is set, then the last one set', () => {
    expect(getReactivityHost()).toBeUndefined();
    const host = { effect: () => () => undefined };
    setReactivityHost(host);
    expect(getReactivityHost()).toBe(host);
  });
});
