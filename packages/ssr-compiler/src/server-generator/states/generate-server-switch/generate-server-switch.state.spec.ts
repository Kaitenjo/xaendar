import { GeneratorContext, parseTemplate, type ContextCache, type SwitchNode } from '@xaendar/compiler';
import { describe, expect, it } from 'vitest';
import type { GenerateChildren } from '../../types/generate-children.type';
import { generateServerSwitch } from './generate-server-switch.state';

const cache = {} as ContextCache;

/**
 * Generates the content of a block written in place as a placeholder naming where it is rendered.
 */
const generateChildren: GenerateChildren = (_nodes, { id, end }) => ({ pieces: [{ html: `{${id}, ${end}}` }] });

/**
 * Generates the code of a `@switch` written at the root of a template.
 */
const generate = (source: string) => {
  const context = new GeneratorContext(cache);
  context.addSignalClassField('kind');
  return Object.assign(generateServerSwitch(parseTemplate(source)[0] as SwitchNode, { id: 'root' }, '0', context, generateChildren), { context });
};

/**
 * The piece closing the blocks of a `@switch`.
 */
const CLOSE = { html: '<!--/xd-switch-->' };

describe('generateServerSwitch', () => {
  it('renders the first @case one of whose values matches, or else the @default wherever it is declared, between the markers holding the position of the block, a block declaring names through a function', () => {
    const { pieces, functionsToProcess, context } = generate('@switch (kind()) { @default { d } @case (\'a\', \'b\') { @let n = 1; } @case (1) { one } }');

    expect(pieces).toEqual([
      {
        statement: [
          '{',
          '  const __value = this.kind();',
          '  if (case0_1$values.indexOf(__value) !== -1) {',
          '    out.push(\'<!--xd-switch:1-->\');',
          '    case0_1.call(this, out, context);',
          '  } else if (case0_2$values.indexOf(__value) !== -1) {',
          '    out.push(\'<!--xd-switch:2-->{case0_2, false}\');',
          '  } else {',
          '    out.push(\'<!--xd-switch:0-->{default0, false}\');',
          '  }',
          '}'
        ].join('\n')
      },
      CLOSE
    ]);
    expect(context.constantDeclarations).toEqual(['const case0_1$values = [\'a\', \'b\'];', 'const case0_2$values = [1];']);
    expect([...functionsToProcess!.keys()]).toEqual(['case0_1']);
  });

  it('reads the values of a @case written with names in the function, once, as the client resolves them', () => {
    const context = new GeneratorContext(cache);
    context.addSignalClassField('kind');
    context.addIdentifier('item', 'variable');
    context.addImportedIdentifier('Status', '__import_Status');
    const { pieces } = generateServerSwitch(parseTemplate('@switch (kind()) { @case (Status.Done, item) { x } }')[0] as SwitchNode, { id: 'root' }, '0', context, generateChildren);

    expect((pieces[0] as { statement: string }).statement).toContain('  if ([__import_Status.Done, _read(context, 0, 5)].indexOf(__value) !== -1) {');
    expect(context.constantDeclarations).toEqual([]);
  });

  it('always renders a @default declared alone', () => {
    expect(generate('@switch (kind()) { @default { d } }').pieces).toEqual([
      { statement: '{\n  const __value = this.kind();\n  out.push(\'<!--xd-switch:0-->{default0, false}\');\n}' },
      CLOSE
    ]);
  });

  it('only evaluates the expression of a @switch without blocks, writing the markers of no block', () => {
    expect(generate('@switch (kind()) { }').pieces).toEqual([{ statement: '{\n  const __value = this.kind();\n  out.push(\'<!--xd-switch-->\');\n}' }, CLOSE]);
  });

  it('writes the markers of no block without a @default when no @case matches', () => {
    expect(generate('@switch (kind()) { @case (1) { one } }').pieces).toEqual([
      {
        statement: [
          '{',
          '  const __value = this.kind();',
          '  if (case0_0$values.indexOf(__value) !== -1) {',
          '    out.push(\'<!--xd-switch:0-->{case0_0, false}\');',
          '  } else {',
          '    out.push(\'<!--xd-switch-->\');',
          '  }',
          '}'
        ].join('\n')
      },
      CLOSE
    ]);
  });

  it('writes no closing marker for the last node of its parent, whose blocks end where the parent does', () => {
    const context = new GeneratorContext(cache);
    context.addSignalClassField('kind');
    const { pieces, functionsToProcess } = generateServerSwitch(parseTemplate('@switch (kind()) { @case (1) { one } @default { @let n = 1; } }')[0] as SwitchNode, { id: 'td0', tag: 'td', end: true }, '0', context, generateChildren, true);

    expect(pieces).toHaveLength(1);
    expect(pieces).not.toContainEqual(CLOSE);
    expect((pieces[0] as { statement: string }).statement).toContain('{td0__case0_0, true}');
    expect(functionsToProcess!.get('td0__default0')!.fn.parent).toEqual({ id: 'td0__default0', tag: 'td', end: true });
  });
});
