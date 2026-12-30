import type { RenderElement } from '../../types/render-element.type';
import { createNamespacedElement } from '../create-element/create-element.util';
import { writeAttribute } from '../write-attribute/write-attribute.util';

/**
 * The models the elements of the templates are copied from, by the constant describing them: `null` once the first
 * element is created, `false` for the ones never copied.
 *
 * N.B. Deliberate: apart from the constants, which the runtime never writes (see {@link RenderElement}).
 */
const models = /* @__PURE__ */ new WeakMap<RenderElement, Element | null | false>();

/**
 * The document of the models: it has no window, so an image, a video or a frame described by a template loads nothing
 * there.
 */
let modelDocument: Document | undefined;

/**
 * Creates an element holding its static attributes, copied from a model kept for the constant describing it, from the
 * second element on: most elements are created once, for which a model would be one element more.
 *
 * N.B. Deliberate, to save memory: the browser shares the list of the attributes among the copies of a node, until one
 * of them is written, while it keeps one for each element whose attributes are written one by one. In the rows of a
 * table that is the attributes of every cell. Do not write them one by one here.
 *
 * An element with `muted` is never copied: the browser mutes a `<video>` only through its property (see
 * `writeAttributeText`), which a copy may not take.
 *
 * @param config - The element, a constant of the module of the template: a native one, as every element with static
 *   attributes is, so that no class decides what it holds.
 * @param statics - Its static attributes.
 * @returns The element, `undefined` when it must be created and its attributes written.
 */
export function copyElement(config: RenderElement, statics: readonly string[]): Element | undefined {
  let model = models.get(config);
  if (model === undefined) {
    models.set(config, statics.includes('muted') ? false : null);
    return undefined;
  }

  if (model === null) {
    modelDocument ??= document.implementation.createHTMLDocument('');
    model = modelDocument.importNode(createNamespacedElement(config.tagName, config.namespace));
    writeStatics(model, statics);
    models.set(config, model);
  }

  return model ? document.importNode(model) : undefined;
}

/**
 * Writes the static attributes of an element, compared first, so that an element adopted from the HTML of the server is
 * not written again.
 *
 * @param element - The element.
 * @param statics - Its static attributes (see `RenderElement.statics`).
 */
export function writeStatics(element: Element, statics: readonly string[]): void {
  for (let i = 0; i < statics.length; i += 2) {
    writeAttribute(element, statics[i], statics[i + 1]);
  }
}
