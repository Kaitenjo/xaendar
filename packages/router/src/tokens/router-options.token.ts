import { DIToken } from '@xaendar/di';
import type { RouterOptions } from '../types/router-options.type';

/**
 * The options of the router of a document, given by `provideRouter`.
 */
export const ROUTER_OPTIONS = new DIToken<RouterOptions>('ROUTER_OPTIONS');
