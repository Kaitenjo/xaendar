import { inject, type InjectOptions, type Token } from '@xaendar/di';
import { HTTP_OPTIONS } from '../../tokens/http-options.token';
import type { HttpInject } from '../../types/http-interceptor.type';
import type { HttpScope } from '../../types/http-scope.type';
import { SERVER } from '../build-flags/build-flags.utils';
import { isCredentialed } from '../credentials/credentials.utils';

/**
 * Creates what the requests of a document are sent with, its root read: the options of `provideHttp` and their
 * interceptors, which inject from it. On the server the root disposes of it once the page is over, which aborts them.
 *
 * @param document - The document.
 * @returns What its requests are sent with.
 */
export function rootScope(document: Document): HttpScope {
  const options = inject(document, HTTP_OPTIONS);
  const { interceptors } = options;
  const injectRoot = ((token: Token<unknown>, given?: InjectOptions) => inject(document, token, given as never)) as HttpInject;
  const controller = SERVER ? new AbortController() : undefined;
  return {
    document,
    options,
    over: controller?.signal,
    intercept(last, held, credentialedOnServer) {
      let next = last;
      for (let i = interceptors.length - 1; i >= 0; i--) {
        const interceptor = interceptors[i];
        const after = next;
        // N.B. Async, as the last step: what an interceptor throws rejects the `next` of the one before it, whose
        // `finally` runs
        next = async request => {
          held.push(request);
          return interceptor(request, after, { inject: injectRoot, credentialed: credentialedOnServer ? credentialedOnServer(request) : isCredentialed(request, document) });
        };
      }

      return next;
    },
    [Symbol.dispose]: controller && (() => controller.abort())
  };
}
