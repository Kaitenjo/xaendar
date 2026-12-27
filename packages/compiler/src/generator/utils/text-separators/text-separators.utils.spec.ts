import { describe, expect, it } from 'vitest';
import { parseTemplate } from '../../../compile/compile';
import type { ElementNode } from '../../../parser/types/nodes/element-node.type';
import type { ContextCache } from '../../../types/context-cache.type';
import { GeneratorContext } from '../../context/context';
import { getTextSeparators } from './text-separators.utils';

/**
 * The scope of the nodes, declaring the template `row`.
 */
const context = new GeneratorContext({} as ContextCache);
context.addIdentifier('row', 'template', 'template_row_0$template');
context.addTemplate('row', 'html');

describe('getTextSeparators()', () => {
  it('separates each interpolation, and a text or a @render following a text', () => {
    const nodes = parseTemplate('Hi { name }!<b>x</b>tail @render row()');

    expect(getTextSeparators(nodes, undefined, 'html', context)).toEqual([false, true, true, false, false, true]);
  });

  it('does not separate a text following an element or a block', () => {
    const nodes = parseTemplate('<b>x</b>tail@if (a) { y }after');

    expect(getTextSeparators(nodes, undefined, 'html', context)).toEqual([false, false, false, false]);
  });

  it('separates neither a @render calling an expression, which the markers of its block separate, nor the text after it', () => {
    const nodes = parseTemplate('tail @render row()()after@render other()end');

    expect(getTextSeparators(nodes, undefined, 'html', context)).toEqual([false, false, false, false, false]);
  });

  it('looks across the nodes rendering nothing, which two texts around them follow each other across', () => {
    const nodes = parseTemplate('a@let b = 1;c');

    expect(getTextSeparators(nodes, undefined, 'html', context)).toEqual([false, false, true]);
  });

  it('separates nothing where the parser reads the content of the element as text', () => {
    const [textarea] = parseTemplate('<textarea>a{ b }c</textarea>') as ElementNode[];
    const [title] = parseTemplate('<title>{ b }</title>') as ElementNode[];
    const [xmp] = parseTemplate('<xmp>{ b }</xmp>') as ElementNode[];

    expect(getTextSeparators(textarea.children, 'textarea', 'html', context)).toEqual([false, false, false]);
    expect(getTextSeparators(title.children, 'title', 'html', context)).toEqual([false]);
    expect(getTextSeparators(xmp.children, 'xmp', 'html', context)).toEqual([false]);
  });

  it('reads the name of the element in any case, as the parser of the browser reads it', () => {
    const [textarea] = parseTemplate('<textarea>a{ b }c</textarea>') as ElementNode[];
    const [title] = parseTemplate('<title>a{ b }</title>') as ElementNode[];

    expect(getTextSeparators(textarea.children, 'TEXTAREA', 'html', context)).toEqual([false, false, false]);
    expect(getTextSeparators(title.children, 'Title', 'html', context)).toEqual([false, false]);
  });

  it('separates the texts of an element of another namespace named like one reading its content as text', () => {
    const [svg] = parseTemplate('<svg><title>{ b }</title></svg>') as ElementNode[];
    const title = svg.children[0] as ElementNode;

    expect(getTextSeparators(title.children, 'title', 'svg', context)).toEqual([true]);
  });
});
