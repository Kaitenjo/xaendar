// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { adoptStyleSheets } from './adopt-style-sheets.util';

describe('adoptStyleSheets', () => {
  it('adopts the stylesheets of the component first, keeping the others after them, never doubled', () => {
    const root = document.createElement('div').attachShadow({ mode: 'open' });
    const base = new CSSStyleSheet();
    const own = new CSSStyleSheet();
    const added = new CSSStyleSheet();

    adoptStyleSheets(root, [base, own]);
    expect(root.adoptedStyleSheets).toEqual([base, own]);

    root.adoptedStyleSheets = [added, ...root.adoptedStyleSheets];
    adoptStyleSheets(root, [base, own]);
    expect(root.adoptedStyleSheets).toEqual([base, own, added]);
  });

  it('adopts in another document copies of the stylesheets constructed there, once per document, holding their rules', () => {
    const base = new CSSStyleSheet();
    base.replaceSync('p { color: red; }');
    const constructed: { rules: string }[] = [];
    /**
     * A stylesheet of the other document, recording its rules.
     */
    class OtherSheet {
      public rules = '';

      constructor() {
        constructed.push(this);
      }

      public replaceSync(rules: string): void {
        this.rules = rules;
      }
    }
    const other = { defaultView: { CSSStyleSheet: OtherSheet } };
    const added = new OtherSheet();
    const root = { ownerDocument: other, adoptedStyleSheets: [] } as unknown as ShadowRoot;
    constructed.length = 0;

    adoptStyleSheets(root, [base]);
    const [copy] = root.adoptedStyleSheets;
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, added as unknown as CSSStyleSheet];
    adoptStyleSheets(root, [base]);

    expect(constructed).toEqual([copy]);
    expect(copy).toBeInstanceOf(OtherSheet);
    expect((copy as unknown as OtherSheet).rules).toContain('color: red');
    expect(root.adoptedStyleSheets).toEqual([copy, added]);
  });

  it('adopts nothing in a document without window, which constructs no stylesheet', () => {
    const root = { ownerDocument: { defaultView: null }, adoptedStyleSheets: [] } as unknown as ShadowRoot;

    adoptStyleSheets(root, [new CSSStyleSheet()]);

    expect(root.adoptedStyleSheets).toEqual([]);
  });
});
