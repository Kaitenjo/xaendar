import { membersOf } from '@xaendar/internals/dom';
import type { RenderElement } from '../../types/render-element.type';
import { createNamespacedElement } from '../create-element/create-element.util';
import { HYDRATION } from '../hydration-flag/hydration-flag.util';
import { writeAttributeText } from '../write-attribute/write-attribute.util';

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
 * not written again. Its `class` and its `part` then get only the names they lack: the others are of a script which ran
 * before the hydration (an extension of the browser, a theme). They are texts already: no `writeAttribute`, whose
 * conversion of the bound values an application binding none would link.
 *
 * @param element - The element.
 * @param statics - Its static attributes (see `RenderElement.statics`).
 */
export function writeStatics(element: Element, statics: readonly string[]): void {
  for (let i = 0; i < statics.length; i += 2) {
    const name = statics[i];
    const text = statics[i + 1];
    const held = HYDRATION && (name === 'class' || name === 'part') && membersOf(element).getAttribute(name);
    writeAttributeText(element, name, held ? addTokens(held, text) : text);
  }
}

/**
 * Adds to the text of a `class`, or of a `part`, the names it lacks.
 *
 * @param held - The text the element holds.
 * @param text - The names the template writes, separated by a space.
 * @returns The text held, the names it lacks after it.
 */
function addTokens(held: string, text: string): string {
  const tokens = held.split(/[\t\n\f\r ]+/);
  const missing = text.split(' ').filter(token => !tokens.includes(token));
  return missing.length ? `${held} ${missing.join(' ')}` : held;
}
