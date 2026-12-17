import { afterEach, describe, expect, it, vi } from 'vitest';
import { createConfigEnvironmentHook } from './config-environment';

/**
 * Runs the hook as Vite does for an environment, without the parameters it does not read.
 */
const run = (name: string, config: object = {}): unknown => (createConfigEnvironmentHook() as unknown as (name: string, config: object) => unknown)(name, config);

describe('createConfigEnvironmentHook()', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('tells the router the bundle of the browser from the ones of the server, by the consumer of the environment', () => {
    vi.stubEnv('VITEST', '');
    expect(run('client')).toEqual({ define: { __XAENDAR_SERVER__: 'false' } });
    expect(run('ssr')).toEqual({ define: { __XAENDAR_SERVER__: 'true' } });
    expect(run('worker', { consumer: 'server' })).toEqual({ define: { __XAENDAR_SERVER__: 'true' } });
    expect(run('client', { consumer: 'server' })).toEqual({ define: { __XAENDAR_SERVER__: 'true' } });
    expect(run('preview', { consumer: 'client' })).toEqual({ define: { __XAENDAR_SERVER__: 'false' } });
  });

  it('defines nothing under Vitest, whose specs keep the whole router', () => {
    expect(run('client')).toBeUndefined();
  });
});
