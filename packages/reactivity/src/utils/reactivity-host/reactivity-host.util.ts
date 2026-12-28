import type { _ReactivityHost } from '../../types/reactivity-host.type';

/**
 * The host in use, `undefined` until a framework sets its own (see `_ReactivityHost`).
 */
let host: _ReactivityHost | undefined;

/**
 * Returns the host in use.
 *
 * @returns The host, `undefined` when none was set.
 */
export function getReactivityHost(): _ReactivityHost | undefined {
  return host;
}

/**
 * Sets the host in use: one for the page, or for the process of a server, whatever copy of the framework sets it.
 *
 * @param next - The host to use from now on, `undefined` for none.
 */
export function setReactivityHost(next: _ReactivityHost | undefined): void {
  host = next;
}
