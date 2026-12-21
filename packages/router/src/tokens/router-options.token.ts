import { DIToken } from '@xaendar/di';
import type { RouterOptions } from '../types/router-options.type';

/**
 * The options of the router of a document, given by `provideRouter`.
 */
export const ROUTER_OPTIONS = /* @__PURE__ */ new DIToken<RouterOptions>('ROUTER_OPTIONS');
