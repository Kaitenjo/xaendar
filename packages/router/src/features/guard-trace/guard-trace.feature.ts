import type { RouteRecord } from '../../models/route-record/route-record.model';
import type { Router } from '../../models/router/router.model';
import type { MaybeAsync } from '../../types/guard.type';
import type { GuardTrace } from '../../types/guard-trace.type';
import type { RouterFeature } from '../../types/router-feature.type';
import { isThenable } from '../../utils/maybe-async/maybe-async.utils';

/**
 * Extends the router with the trace of its guards and preloads.
 *
 * @param Base - The router to extend.
 * @returns The router reporting each of them.
 */
function traced(Base: typeof Router): typeof Router {
  return class TracedRouter extends Base {
    protected override _call<Value>(kind: GuardTrace['kind'], record: RouteRecord, url: string, call: () => MaybeAsync<Value>, name?: string): MaybeAsync<Value> {
      const started = performance.now();
      let asynchronous = false;
      const report = (result: unknown, error: unknown): void => {
        let path = '';
        for (let at: RouteRecord | undefined = record; at; at = at.parent) {
          path = at.segments.length ? `/${at.segments.join('/')}${path}` : path;
        }

        try {
          this._options.guardTrace!({ kind, route: record.route, path: path || '/', name, url, result, error, duration: asynchronous ? performance.now() - started : 0 });
        } catch (failure) {
          // A report that throws never becomes the answer of the guard
          reportError(failure);
        }
      };

      let answer: MaybeAsync<Value>;
      try {
        answer = super._call(kind, record, url, call, name);
      } catch (error) {
        report(undefined, error);
        throw error;
      }

      if (!isThenable(answer)) {
        report(answer, undefined);
        return answer;
      }

      asynchronous = true;
      return Promise.resolve(answer).then(result => {
        report(result, undefined);
        return result;
      }, (error: unknown) => {
        report(undefined, error);
        throw error;
      });
    }
  };
}

/**
 * Writes a trace to the console, as `withGuardTrace()` does without a function.
 *
 * @param trace - What a guard or a preload answered.
 */
function log({ kind, path, name, url, result, error, duration }: GuardTrace): void {
  let answer: string;
  if (error !== undefined) {
    answer = `threw ${String(error)}`;
  } else if (kind === 'preload') {
    answer = 'loaded';
  } else {
    answer = typeof result === 'string' ? `redirect "${result}"` : typeof result === 'object' ? `redirect ${describe(result)}` : String(result);
  }

  console.debug(`[router] ${url}: ${kind}${name === undefined ? '' : ` "${name}"`} of "${path}" → ${answer}${duration ? ` (${Math.round(duration)} ms)` : ''}`);
}

/**
 * Describes the redirect command of a guard: its target, never its `data`, which may be anything.
 *
 * @param command - The command, a `RedirectCommand` or an `ExternalRedirect`.
 * @returns Its path or its URL, between quotes.
 */
function describe(command: unknown): string {
  const { path, url } = command as { path?: unknown, url?: unknown };
  return `"${String(path ?? url)}"`;
}

/**
 * Reports what each guard and each preload answers, as the navigations run: why a page does not open (which guard
 * refused, which one redirected, and where), in which order they ran, how long a preload took. Without a function the
 * trace is written to the console (`console.debug`); with one, each answer is given to it, to collect them in a spec
 * or to send the slow ones to a monitoring. For developing: leave it out of the production build, where it is not
 * bundled then.
 *
 * @param report - Receives each answer, the console by default.
 * @returns The feature, for `provideRouter`, next to `withGuards()` or `withPreloads()`.
 * @example
 * provideRouter(routes, withGuards(), ...(import.meta.env.DEV ? [withGuardTrace()] : []));
 * // [router] /admin/users: canActivate of "/admin" → redirect "/login" (12 ms)
 */
export function withGuardTrace(report: (trace: GuardTrace) => void = log): RouterFeature {
  return { order: 8, extend: traced, options: { guardTrace: report } };
}
