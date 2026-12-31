import { describe, expect, it } from 'vitest';
import { isLinear } from '../../../../../internals/src/testing/time-growth.testing';
import { getContentTemplateContext } from './content-template-context.utils';

/**
 * The context at the end of a source, with the text of its span.
 */
const contextAt = (source: string) => {
  const context = getContentTemplateContext(source, source.length);
  return context && { tagName: context.tagName, is: context.is, written: source.slice(context.span.start, context.span.end) };
};

describe('getContentTemplateContext', () => {
  it('finds the element a <template> whose name is being written is a child of', () => {
    expect(contextAt('<my-list><template ')).toEqual({ tagName: 'my-list', is: undefined, written: '' });
    expect(contextAt('<my-list label="a">\n  <b>x</b><br><img/><template ro')).toEqual({ tagName: 'my-list', is: undefined, written: 'ro' });
    expect(contextAt('<ul is="x-list" class="a"><template $r')).toEqual({ tagName: 'ul', is: 'x-list', written: '$r' });
  });

  it('skips the elements closed before, the unclosed ones inside them included, and the templates declared before', () => {
    expect(contextAt('<my-list><template row()><b></template><template ')).toEqual({ tagName: 'my-list', is: undefined, written: '' });
    expect(contextAt('<my-list></my-list></x-unknown><template ')).toBeUndefined();
    expect(contextAt('<my-list><legacy:acme-a></acme-a><legacy:acme-b></legacy:acme-b><template ')).toEqual({ tagName: 'my-list', is: undefined, written: '' });
  });

  it('reads thousands of elements left open before end tags closing nothing in linear time', () => {
    const read = (length: number): ReturnType<typeof contextAt> => contextAt(`${'<i>'.repeat(length)}${'</b>'.repeat(length)}<template `);
    expect(read(20_000)).toEqual({ tagName: 'i', is: undefined, written: '' });
    expect(isLinear(read, 2_500)).toBe(true);
  });

  it('finds nothing outside the name of a <template>, nor when the template cannot be lexed up to it', () => {
    expect(contextAt('<my-list><template row(')).toBeUndefined();
    expect(contextAt('<my-list><templates ')).toBeUndefined();
    expect(contextAt('<my-list>@foo <template ')).toBeUndefined();
    expect(contextAt('<template ')).toBeUndefined();
  });

  it('reads a name written with letters beyond ASCII whole', () => {
    expect(contextAt('<my-list><template città')).toEqual({ tagName: 'my-list', is: undefined, written: 'città' });
    expect(contextAt('<my-list><template è')).toEqual({ tagName: 'my-list', is: undefined, written: 'è' });
    expect(contextAt('<my-list><template a€')).toBeUndefined();
  });
});
