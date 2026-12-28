import type { PageLink } from '@xaendar/common';

/**
 * Adds to the links of a page the preload of the modules the browser needs to hydrate the components rendered: it finds
 * them with the page, instead of one after the other, each once the module importing it ran.
 *
 * @param links - The links the code of the page gave, if any: one of them preloading a module already stays as it is.
 * @param modules - The URLs of the modules.
 * @returns The links of the page, `links` itself without modules to add.
 */
export function addModulePreloads(links: readonly PageLink[] | undefined, modules: ReadonlySet<string>): readonly PageLink[] | undefined {
  const added = new Array<PageLink>();
  for (const href of modules) {
    if (!links?.some(link => link.rel === 'modulepreload' && link.href === href)) {
      added.push({ rel: 'modulepreload', href });
    }
  }

  return added.length ? [...links ?? [], ...added] : links;
}
