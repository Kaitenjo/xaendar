import type { _BoundTemplate } from '../../types/bound-template.type';
import type { ContentTemplate } from '../../types/content-template.type';
import type { _Context } from '../../types/context.type';
import type { _RenderElementTemplate } from '../../types/render-element-template.type';
import type { TemplateRef } from '../../types/template-ref.type';
import { _templateRef } from '../template/template.util';

/**
 * The templates passed as content to each element, in the order they are written: each one is its name, the template
 * read as a value, then its static attributes, `undefined` when it has none.
 *
 * N.B. Deliberate, to save memory: a `WeakMap` holding an array of the exact number of templates, only for the elements
 * receiving some, instead of a member of every element or a `Map` per element. Do not keep them on the elements.
 */
const contentTemplates = new WeakMap<object, readonly (string | _BoundTemplate | Readonly<Record<string, string>> | undefined)[]>();

/**
 * The number of slots of each template in the entries of an element.
 */
const ENTRY_SIZE = 3;

/**
 * The attributes of a template written without any, shared by all of them.
 */
const NO_ATTRIBUTES: Readonly<Record<string, string>> = /* @__PURE__ */ Object.freeze({});

/**
 * The templates of a name no template is passed under, shared by every element.
 */
export const NO_CONTENT_TEMPLATES: readonly never[] = /* @__PURE__ */ Object.freeze([]);

/**
 * Passes to the element of a component the templates written among its children (`<my-list><template row(item:
 * Item)>…</template></my-list>`), before the element is connected, so that the component reads them with
 * `@Query.contentTemplate` from its first render, the one of the server and the hydration included: each one is the
 * template read as a value in the context rendering the element, which declares it, with its static attributes.
 *
 * @param element - The element of the component, a `ServerElement` on the server.
 * @param context - The context rendering the element.
 * @param templates - The templates written among the children of the element.
 */
export function _setContentTemplates(element: object, context: _Context, templates: readonly _RenderElementTemplate[]): void {
  const entries = new Array<string | _BoundTemplate | Readonly<Record<string, string>> | undefined>(templates.length * ENTRY_SIZE);
  for (let i = 0; i < templates.length; i++) {
    const { name, template, attributes } = templates[i];
    entries[i * ENTRY_SIZE] = name;
    entries[i * ENTRY_SIZE + 1] = _templateRef(context, 0, template);
    entries[i * ENTRY_SIZE + 2] = attributes;
  }

  contentTemplates.set(element, entries);
}

/**
 * Returns the template passed as content to an element under a name (see {@link _setContentTemplates}): the first
 * one, when several are.
 *
 * @param element - The element of the component.
 * @param name - The name of the template.
 * @returns The template read as a value, `undefined` if none is passed under the name.
 */
export function getContentTemplate(element: object, name: string): _BoundTemplate | undefined {
  const entries = contentTemplates.get(element);
  if (entries) {
    for (let i = 0; i < entries.length; i += ENTRY_SIZE) {
      if (entries[i] === name) {
        return entries[i + 1] as _BoundTemplate;
      }
    }
  }

  return undefined;
}

/**
 * Returns all the templates passed as content to an element under a name, in the order they are written, each one
 * with its static attributes (see {@link _setContentTemplates}).
 *
 * @template Params - The parameters of the templates.
 * @param element - The element of the component.
 * @param name - The name of the templates.
 * @returns The templates, a frozen array of frozen ones (a shared empty one when none has the name), `undefined` if the
 *   element is passed no template at all yet.
 *
 * N.B. Deliberate, to save memory: the templates are counted first, so that the array has their exact number, as the
 * component keeps it for its whole life. Do not `push` into an empty array, which keeps spare slots.
 */
export function getContentTemplates<Params extends unknown[]>(element: object, name: string): readonly ContentTemplate<Params>[] | undefined {
  const entries = contentTemplates.get(element);
  if (!entries) {
    return undefined;
  }

  let count = 0;
  for (let i = 0; i < entries.length; i += ENTRY_SIZE) {
    if (entries[i] === name) {
      count++;
    }
  }

  if (!count) {
    return NO_CONTENT_TEMPLATES;
  }

  const templates = new Array<ContentTemplate<Params>>(count);
  for (let i = 0, j = 0; i < entries.length; i += ENTRY_SIZE) {
    if (entries[i] === name) {
      const attributes = (entries[i + 2] as Readonly<Record<string, string>> | undefined) ?? NO_ATTRIBUTES;
      templates[j++] = Object.freeze({ template: entries[i + 1] as unknown as TemplateRef<Params>, attributes });
    }
  }

  return Object.freeze(templates);
}
