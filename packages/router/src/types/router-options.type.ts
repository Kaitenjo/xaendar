import type { Bases } from '../utils/bases/bases.utils';
import type { HeadContext, PageHead } from './page-head.type';
import type { GuardTrace } from './guard-trace.type';
import type { RouteTitle } from './title-context.type';

/**
 * What the features of `provideRouter` give the router, merged: each field is the value of one of them.
 */
export type RouterOptions = {
  /**
   * The error page of the routes declaring none (`withErrorComponent`).
   */
  readonly errorComponent?: CustomElementConstructor;
  /**
   * The title of the error pages whose route declares none (`withErrorComponent`).
   */
  readonly errorTitle?: string | RouteTitle;
  /**
   * Makes the title of the document from the one of a route (`withTitle`).
   */
  readonly title?: (title: string) => string;
  /**
   * Gives the head of the page shown (`withHead`).
   */
  readonly head?: (context: HeadContext) => PageHead | undefined;
  /**
   * The origin the head writes its URLs with, the one of the document or of the request without it (`withHead`).
   */
  readonly headOrigin?: string;
  /**
   * Whether the navigations are animated with a view transition unless `navigate` says otherwise, `false` for the ones
   * asking for it only (`withViewTransitions`).
   */
  readonly viewTransitions?: boolean;
  /**
   * Receives what each guard and preload answers (`withGuardTrace`).
   */
  readonly guardTrace?: (trace: GuardTrace) => void;
  /**
   * The element taking the focus once a navigation shows another page, a selector or a function answering it: only
   * with `withFocus()`.
   */
  readonly focus?: string | (() => Element | null | undefined);
  /**
   * The most pages kept out of the document (`withKeepAlive`).
   */
  readonly maxKept?: number;
  /**
   * The paths the server answers, which the router leaves to the browser.
   */
  readonly serverPaths?: readonly string[];
  /**
   * The bases of the variants of the application (`withBases`), the longest first.
   */
  readonly bases?: Bases;
  /**
   * Changes the variant before a page under another base is shown (`withBases`).
   */
  readonly enterBase?: (key: string, base: string) => void | Promise<void>;
};
