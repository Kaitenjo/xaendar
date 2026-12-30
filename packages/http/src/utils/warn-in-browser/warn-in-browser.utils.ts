import { DEV } from '../build-flags/build-flags.utils';

/**
 * Warns, in development, that a feature of the server is given in the browser too, which has no use for it: the
 * addresses it is given, the one of a host of the internal network among them, may be in the JavaScript every visitor
 * downloads, from which no bundler is sure to drop the arguments of a call.
 *
 * @param feature - The name of the feature.
 */
export function warnInBrowser(feature: string): void {
  if (DEV) {
    console.warn(`@xaendar/http: ${feature}() is called in the browser, which ignores it, while its JavaScript may show everyone the address it is given: give it to provideHttp() in the entry of the server alone (entry-server.ts)`);
  }
}
