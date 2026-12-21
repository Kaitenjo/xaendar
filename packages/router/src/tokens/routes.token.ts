import { DIToken } from '@xaendar/di';
import type { Route } from '../types/route.type';

/**
 * The table of the routes the router of a document matches, given by `provideRouter`.
 */
export const ROUTES = /* @__PURE__ */ new DIToken<readonly Route[]>('ROUTES');
