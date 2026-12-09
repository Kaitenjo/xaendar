/**
 * Finds, in development, the content a template gives an element `@@innerHtml` renders into: the directive starts
 * before its element renders its children, which follow the HTML it wrote, and the next HTML replaces them. The nodes
 * the element holds beyond the ones the HTML gave it are the ones of the template.
 *
 * The check follows what the directive writes until the template rendered the element: the HTML may change before
 * that, as an effect of the flush rendering the element gives it another one, which holds another number of nodes and
 * replaces the ones the template gave.
 */
export class TemplateContentCheck {
  /**
   * The element the HTML is rendered into.
   */
  private readonly _element: Element;
  /**
   * The number of nodes the HTML written last gave the element.
   */
  private _written: number;
  /**
   * Whether an HTML replaced nodes the template gave the element, which it no longer holds.
   */
  private _replaced = false;

  /**
   * Starts following an element, once the directive wrote its first HTML into it.
   *
   * @param element - The element.
   */
  constructor(element: Element) {
    this._element = element;
    this._written = element.childNodes.length;
  }

  /**
   * Notes whether the template gave the element content so far, before another HTML replaces it.
   */
  public beforeWrite(): void {
    this._replaced ||= this._element.childNodes.length > this._written;
  }

  /**
   * Notes the nodes the HTML just written gave the element.
   */
  public afterWrite(): void {
    this._written = this._element.childNodes.length;
  }

  /**
   * Ensures the template gave the element no content, once it rendered it.
   *
   * @throws When the element holds more nodes than the HTML gave it, or held more before another HTML replaced them.
   */
  public assert(): void {
    if (this._replaced || this._element.childNodes.length > this._written) {
      const tag = this._element.localName;
      throw new Error(`@@innerHtml is applied to an <${tag}> the template gives content: the HTML replaces it, write the element empty, e.g. <${tag} @@innerHtml(html="{ html }") />`);
    }
  }
}
