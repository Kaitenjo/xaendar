// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { _getElementRef, _queryElementRef, _setElementRef } from './element-refs.util';

describe('element refs', () => {
  it('gives the name of the ref naming an element, once a query looks for the ref', () => {
    _queryElementRef('field');
    const element = document.createElement('input');
    _setElementRef(element, 'field');

    expect(_getElementRef(element)).toBe('field');
  });

  it('does not register an element named by a ref no query looks for', () => {
    const element = document.createElement('input');
    _setElementRef(element, 'unread');

    expect(_getElementRef(element)).toBeUndefined();
  });

  it('gives nothing for an element no ref names', () => {
    expect(_getElementRef(document.createElement('input'))).toBeUndefined();
  });
});
