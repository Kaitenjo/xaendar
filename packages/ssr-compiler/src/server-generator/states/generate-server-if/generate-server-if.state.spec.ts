import { GeneratorContext, parseTemplate, type ContextCache, type IfNode } from '@xaendar/compiler';
import { describe, expect, it } from 'vitest';
import type { GenerateChildren } from '../../types/generate-children.type';
import { generateServerIf } from './generate-server-if.state';

const cache = {} as ContextCache;

/**
 * Generates the content of a block written in place as a placeholder naming where it is rendered.
 */
const generateChildren: GenerateChildren = (_nodes, { id, tag, end }) => ({ pieces: [{ html: `{${id} in ${tag}, ${end}}` }] });

describe('generateServerIf', () => {
  it('writes in place the block of the first branch whose condition holds, between the markers holding its index', () => {
    const node = parseTemplate('@if (a()) { 1 } @else if (b) { 2 } @else if (c) { 3 } @else { 4 }')[0] as IfNode;
    const context = new GeneratorContext(cache);
    context.addSignalClassField('a');

    const { pieces, functionsToProcess } = generateServerIf(node, { id: 'ul0', tag: 'ul' }, '2', context, generateChildren);

    expect(pieces).toEqual([
      {
        statement: [
          'if (this.a()) {',
          '  out.push(\'<!--xd-if:0-->{ul0__if2 in ul, false}\');',
          '} else if (this.b) {',
          '  out.push(\'<!--xd-if:1-->{ul0__elseIf2_0 in ul, false}\');',
          '} else if (this.c) {',
          '  out.push(\'<!--xd-if:2-->{ul0__elseIf2_1 in ul, false}\');',
          '} else {',
          '  out.push(\'<!--xd-if:3-->{ul0__else2 in ul, false}\');',
          '}'
        ].join('\n')
      },
      { html: '<!--/xd-if-->' }
    ]);
    expect(functionsToProcess!.size).toBe(0);
  });

  it('renders a block declaring names through a function named like the one of the client', () => {
    const node = parseTemplate('@if (a) { @let n = 1; } @else { 2 }')[0] as IfNode;

    const { pieces, functionsToProcess } = generateServerIf(node, { id: 'ul0', tag: 'ul' }, '2', new GeneratorContext(cache), generateChildren);

    expect(pieces[0]).toEqual({
      statement: 'if (this.a) {\n  out.push(\'<!--xd-if:0-->\');\n  ul0__if2.call(this, out, context);\n} else {\n  out.push(\'<!--xd-if:1-->{ul0__else2 in ul, false}\');\n}'
    });
    expect([...functionsToProcess!.keys()]).toEqual(['ul0__if2']);
    expect(functionsToProcess!.get('ul0__if2')!.fn.parent).toEqual({ id: 'ul0__if2', tag: 'ul', end: false });
  });

  it('writes the markers of no branch without an @else when no condition holds', () => {
    const node = parseTemplate('@if (visible) { 1 }')[0] as IfNode;

    const { pieces } = generateServerIf(node, { id: 'root', tag: 'p' }, '0', new GeneratorContext(cache), generateChildren);

    expect(pieces).toEqual([
      { statement: 'if (this.visible) {\n  out.push(\'<!--xd-if:0-->{if0 in p, false}\');\n} else {\n  out.push(\'<!--xd-if-->\');\n}' },
      { html: '<!--/xd-if-->' }
    ]);
  });

  it('writes no closing marker for the last node of its parent, whose branches end where the parent does', () => {
    const node = parseTemplate('@if (visible) { 1 } @else { @let n = 1; }')[0] as IfNode;

    const { pieces, functionsToProcess } = generateServerIf(node, { id: 'td0', tag: 'td', end: true }, '0', new GeneratorContext(cache), generateChildren, true);

    expect(pieces).toEqual([
      { statement: 'if (this.visible) {\n  out.push(\'<!--xd-if:0-->{td0__if0 in td, true}\');\n} else {\n  out.push(\'<!--xd-if:1-->\');\n  td0__else0.call(this, out, context);\n}' }
    ]);
    expect(functionsToProcess!.get('td0__else0')!.fn.parent).toEqual({ id: 'td0__else0', tag: 'td', end: true });
  });
});
