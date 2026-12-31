import { membersOf } from '@xaendar/internals/dom';

import type { VirtualWindow } from '../../models/virtual-window/virtual-window.model';

/**
 * The stylesheet keeping the room of the rows not rendered: created once.
 *
 * N.B. Deliberate: boxes generated before and after the rows, and not a padding, which a `<tbody>` does not take and which
 * makes an element that scrolls by itself as high as all of its rows.
 */
let spacerSheet: CSSStyleSheet | undefined;

/**
 * Writes the style giving {@link adoptSpacerSheet} the room of the rows a list does not render, with the anchoring of the
 * scroll of the browser off: `RowsViewport` keeps the rows in view in their place.
 *
 * @param window - The part of the list rendered.
 * @returns The declarations.
 */
export function toSpacerStyle(window: VirtualWindow): string {
  const { before, after } = window.room();
  return `overflow-anchor: none; --xd-rows-before: ${before}px; --xd-rows-after: ${after}px;`;
}

/**
 * Has the shadow root, or the document, holding a list keep the room of its rows not rendered.
 *
 * @param element - The element holding the rows.
 */
export function adoptSpacerSheet(element: Element): void {
  if (!spacerSheet) {
    spacerSheet = new CSSStyleSheet();
    spacerSheet.replaceSync('[style*="--xd-rows-"]::before{content:"";display:block;height:var(--xd-rows-before)}[style*="--xd-rows-"]::after{content:"";display:block;height:var(--xd-rows-after)}');
  }

  const root = membersOf(element).getRootNode() as Document | ShadowRoot;
  if (!root.adoptedStyleSheets.includes(spacerSheet)) {
    root.adoptedStyleSheets.push(spacerSheet);
  }
}
