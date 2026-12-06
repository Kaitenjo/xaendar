import type { AttributeOwner } from '../types/attribute-owner.type';

/**
 * What an attribute of an element of the server DOM holds, read from its text once and kept, such as the declarations of
 * the inline style or the tokens of the `classList`: the changes are made to it and written into the attribute only when
 * the attribute is read again, as the browser serializes the CSSOM and the token lists.
 *
 * N.B. Deliberate: parsed again and written at each change, a value of many keys bound from the data of a user (a style
 * of thousands of declarations) took a time quadratic in their number, at each request of the page (4,000 declarations:
 * 14 s). The owner calls {@link _flush} before reading the attribute, {@link _drop} when it is written otherwise: keep
 * both calls in `ServerElement`.
 */
export abstract class ServerAttributeModel<T> {
  /**
   * What the attribute holds, `undefined` until it is read.
   */
  private _model: T | undefined;
  /**
   * The text of the attribute {@link _model} was read from or written as, `null` when the element did not have it.
   */
  private _text: string | null = null;
  /**
   * Whether {@link _model} changed since it was written into the attribute.
   */
  private _changed = false;

  /**
   * Creates the model of an attribute.
   *
   * @param _owner - The element owning the attribute.
   * @param _attribute - The name of the attribute.
   */
  constructor(
    protected readonly _owner: AttributeOwner,
    protected readonly _attribute: string
  ) { }

  /**
   * Writes the changes of the model into the attribute, called by the owner before it reads the attribute.
   */
  public _flush(): void {
    if (!this._changed) {
      return;
    }

    const model = this._model as T;
    const text = this._serialize(model);
    this._changed = false;
    this._owner.setAttribute(this._attribute, text);
    // The owner drops the model as the attribute is written: it is the one written
    this._model = model;
    this._text = text;
  }

  /**
   * Forgets the model, called by the owner when the attribute is written or removed otherwise: it is read again from
   * the attribute.
   */
  public _drop(): void {
    this._changed = false;
    this._model = undefined;
  }

  /**
   * Tells whether the element has the attribute, or will have it once the changes are written.
   *
   * @returns `true` when it has it.
   */
  protected _isPresent(): boolean {
    this._read();
    return this._changed || this._text !== null;
  }

  /**
   * Reads the model: the one changed, else the one of the text of the attribute, parsed when the text changed.
   *
   * @returns The model, not to be changed (see {@link _change}).
   */
  protected _read(): T {
    if (this._changed) {
      return this._model as T;
    }

    const text = this._owner.getAttribute(this._attribute);
    if (this._model === undefined || text !== this._text) {
      this._model = this._parse(text ?? '');
      this._text = text;
    }

    return this._model;
  }

  /**
   * Gives the model to change, written into the attribute once it is read. An element without the attribute gets it at
   * once, empty, so that it keeps its place among the attributes, as the browser writes it at the first change.
   *
   * @returns The model.
   */
  protected _change(): T {
    const model = this._read();
    if (!this._changed) {
      if (this._text === null) {
        this._owner.setAttribute(this._attribute, '');
        this._model = model;
        this._text = '';
      }

      this._changed = true;
    }

    return model;
  }

  /**
   * Reads the model from the text of the attribute.
   *
   * @param text - The text, empty when the element does not have the attribute.
   * @returns The model.
   */
  protected abstract _parse(text: string): T;

  /**
   * Writes the model as the text of the attribute.
   *
   * @param model - The model.
   * @returns The text.
   */
  protected abstract _serialize(model: T): string;
}
