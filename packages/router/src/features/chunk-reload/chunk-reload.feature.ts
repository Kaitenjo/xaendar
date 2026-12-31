import { INITIAL_STATE, type Router } from '../../models/router/router.model';
import type { RouterFeature } from '../../types/router-feature.type';
import { loadDocument } from '../../utils/load-document/load-document.utils';

/**
 * Extends the router with the reload of the document for a lazy route that fails to load.
 *
 * @param Base - The router to extend.
 * @returns The router loading the document again.
 */
function reloading(Base: typeof Router): typeof Router {
  return class ReloadingRouter extends Base {
    protected override _reloadFor(url: URL): boolean {
      // never for the first URL, which the document just loaded (no loop), on the server nor offline, where the
      // document would not load either
      if (this._server || this._state.get() === INITIAL_STATE || navigator.onLine === false) {
        return false;
      }

      loadDocument(this, url.href, false);
      return true;
    }
  };
}

const CHUNK_RELOAD: RouterFeature = { order: 7, extend: reloading };

/**
 * Loads the document at the URL of a navigation whose lazy route (`load`) fails to load. After a deployment the pages
 * left open still name the files of the previous build, which the server no longer has: the first navigation to a
 * lazy route fails for good. With this feature the browser then loads the destination as a document, which brings the
 * new build, instead of showing the error page. Never for the first URL of a document (a file missing right after a
 * load would reload in a loop) nor offline: those show the error page, or reject, as without the feature.
 *
 * @returns The feature, for `provideRouter`.
 * @example
 * provideRouter(routes, withGuards(), withChunkReload());
 */
export function withChunkReload(): RouterFeature {
  return CHUNK_RELOAD;
}
