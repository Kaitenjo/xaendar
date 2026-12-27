/**
 * The copies of the stylesheets of the components in each document other than the one their module was loaded in, by
 * stylesheet: one per stylesheet and document.
 */
const copies = new WeakMap<Document, WeakMap<CSSStyleSheet, CSSStyleSheet>>();

/**
 * Adopts the stylesheets of a component in its shadow root, first and in their order, keeping the ones other code adopted
 * there (the application, a directive), after them: adopted again at every render, the ones of the component are
 * recognized by identity and never doubled.
 *
 * A stylesheet is adopted only in the document it was constructed in, the one the module of the component was loaded
 * in, or the browser throws: a component moved into another document (a same-origin `<iframe>`, a popup, a
 * Picture-in-Picture window), whose shadow root the browser empties of them, adopts copies of its stylesheets
 * constructed in that document, once per document, holding the rules the stylesheets held then. A document without
 * window, which constructs no stylesheet, adopts none.
 *
 * @param root - The shadow root of the component.
 * @param own - The stylesheets of the component.
 */
export function adoptStyleSheets(root: ShadowRoot, own: readonly CSSStyleSheet[]): void {
  const { ownerDocument } = root;
  let sheets = own;
  if (ownerDocument !== document) {
    const view = ownerDocument.defaultView;
    if (!view) {
      return;
    }

    sheets = own.map(sheet => copyIn(ownerDocument, view, sheet));
  }

  const current = root.adoptedStyleSheets;
  const foreign = current.length ? current.filter(sheet => !sheets.includes(sheet)) : current;
  root.adoptedStyleSheets = foreign.length ? sheets.concat(foreign) : sheets.slice();
}

/**
 * Gives the copy of a stylesheet constructed in a document, constructing it the first time.
 *
 * @param ownerDocument - The document.
 * @param view - Its window.
 * @param sheet - The stylesheet.
 * @returns The copy.
 */
function copyIn(ownerDocument: Document, view: Window & typeof globalThis, sheet: CSSStyleSheet): CSSStyleSheet {
  let sheets = copies.get(ownerDocument);
  if (!sheets) {
    sheets = new WeakMap();
    copies.set(ownerDocument, sheets);
  }

  let copy = sheets.get(sheet);
  if (!copy) {
    copy = new view.CSSStyleSheet();
    copy.replaceSync(Array.from(sheet.cssRules, rule => rule.cssText).join('\n'));
    sheets.set(sheet, copy);
  }

  return copy;
}
