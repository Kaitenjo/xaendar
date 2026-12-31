import { _markTemplate } from '@xaendar/core';
import { escapeRawText } from '@xaendar/internals';
import type { ServerRenderDefinition } from '../../types/server-render-definition.type';
import type { ServerRenderFunction } from '../../types/server-render-function.type';

/**
 * The definition registered for each component class, kept out of the class, as the one of the client.
 */
const definitions = new WeakMap<object, ServerRenderDefinition>();

/**
 * Registers what the server renders a component class with. Invoked by the static block the build adds to every
 * component in the modules evaluated on the server.
 *
 * @param klass - The component class.
 * @param render - The function rendering its template on the server.
 * @param css - The CSS of its stylesheets, in their order, `undefined` for a file without rules: they are written in one
 *   `<style>` of its shadow root, which the browser replaces with the stylesheets it adopts. Escaped here, once, rather
 *   than for each instance the pages render.
 * @param modules - The URLs of the files the browser loads to hydrate the component, if the build knows them.
 */
export function _defineServerRender(klass: object, render: ServerRenderFunction, css?: string | ReadonlyArray<string | undefined>, modules?: readonly string[]): void {
  const text = typeof css === 'string' || css === undefined ? css : css.filter(part => part !== undefined).join('\n');
  definitions.set(klass, { render, ...text && { css: escapeRawText(text, 'style') }, ...modules && { modules } });
  // A customized built-in element attaches its shadow root only when it has a template, which core would not know of
  _markTemplate(klass);
}

/**
 * Retrieves what the server renders exactly `klass` with: as on the client, a subclass never inherits the template of
 * its ancestors.
 *
 * @param klass - The component class.
 * @returns The definition, `undefined` when none is registered.
 */
export function _getServerRender(klass: object): ServerRenderDefinition | undefined {
  return definitions.get(klass);
}
