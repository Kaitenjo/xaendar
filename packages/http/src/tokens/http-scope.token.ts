import { DIToken } from '@xaendar/di';
import type { HttpScope } from '../types/http-scope.type';
import { inFixtures } from '../utils/in-fixtures/in-fixtures.utils';
import { rootScope } from '../utils/root-scope/root-scope.utils';

/**
 * What the requests of a document are sent with, by the `HttpClient` and by `httpRequest()`: one per root.
 */
export const HTTP_SCOPE = /* @__PURE__ */ inFixtures(/* @__PURE__ */ new DIToken<HttpScope>('HttpScope', { factory: rootScope }));
