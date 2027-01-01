import type { Token } from '@xaendar/di';
import { HTTP_OPTIONS } from '../../tokens/http-options.token';
import { DEV_MODE } from '../dev-mode/dev-mode.util';

/**
 * The key `@xaendar/di` reads, in development, on a token the root creates by itself: the token it reads its options from.
 */
const FIXTURE_SOURCE = /* @__PURE__ */ Symbol.for('xaendar.fixtureSource');

/**
 * Has a token the root creates from the options of `provideHttp` created again in a fixture of `@xaendar/core/testing`
 * given `provideHttp` among its `providers`: the requests of the component and of its subtree go through the interceptors
 * of the fixture, whatever the root was given. Nothing in a build for production.
 *
 * N.B. Deliberate: written on the token, not in what `provideHttp` gives, which would bring the client into the bundle of
 * the bootstrap.
 *
 * @template Target - The type of the token.
 * @param token - The token.
 * @returns The token.
 */
export function inFixtures<Target extends Token<unknown>>(token: Target): Target {
  if (DEV_MODE) {
    Object.defineProperty(token, FIXTURE_SOURCE, { value: HTTP_OPTIONS });
  }

  return token;
}
