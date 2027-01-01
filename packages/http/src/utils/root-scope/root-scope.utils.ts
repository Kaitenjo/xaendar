import { inject, type InjectOptions, type Token } from '@xaendar/di';
import { HTTP_OPTIONS } from '../../tokens/http-options.token';
import type { HttpContext, HttpInject } from '../../types/http-interceptor.type';
import type { HttpScope } from '../../types/http-scope.type';
import { SERVER } from '../build-flags/build-flags.utils';
import { isCredentialed } from '../credentials/credentials.utils';
import { DEV_MODE } from '../dev-mode/dev-mode.util';
import { pageOf } from '../server-page/server-page.utils';

/**
 * Creates what the requests of a document are sent with, its root read: the options of `provideHttp` and their
 * interceptors, which inject from it. On the server the root disposes of it once the page is over, which aborts them.
 *
 * @param root - The document. In a test, the component of a fixture given `provideHttp` among its providers, whose
 *   options and services the requests of its subtree then use (see {@link inFixtures}).
 * @returns What its requests are sent with.
 */
export function rootScope(root: Node): HttpScope {
  const document = (DEV_MODE ? root.ownerDocument ?? root : root) as Document;
  const options = inject(root, HTTP_OPTIONS);
  const { interceptors } = options;
  const injectRoot = ((token: Token<unknown>, given?: InjectOptions) => inject(root, token, given as never)) as HttpInject;
  const controller = SERVER ? new AbortController() : undefined;
  const serverPage = SERVER ? pageOf(document) : undefined;
  return {
    document,
    options,
    over: controller?.signal,
    shared: options.share?.(serverPage !== undefined),
    intercept(last, held, page) {
      let next = last;
      for (let i = interceptors.length - 1; i >= 0; i--) {
        const interceptor = interceptors[i];
        const after = next;
        // N.B. Async, as the last step: what an interceptor throws rejects the `next` of the one before it, whose
        // `finally` runs
        next = async request => {
          held.push(request);
          const context: HttpContext = { inject: injectRoot, credentialed: (page?.isCredentialed ?? isCredentialed)(request, document), pageRequest: SERVER ? serverPage?.request : undefined };
          if (!SERVER || !page) {
            return interceptor(request, after, context);
          }

          let passed = false;
          const response = await interceptor(request, passing => {
            passed = true;
            return after(passing);
          }, context);
          if (!passed) {
            page.answeredBy(request, response);
          }

          return response;
        };
      }

      return next;
    },
    [Symbol.dispose]: controller && (() => controller.abort())
  };
}
