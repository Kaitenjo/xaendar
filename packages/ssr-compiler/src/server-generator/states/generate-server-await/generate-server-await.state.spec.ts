import { GeneratorContext, parseTemplate, type AwaitNode, type ContextCache } from '@xaendar/compiler';
import { describe, expect, it } from 'vitest';
import { generateServerAwait } from './generate-server-await.state';

const cache = {} as ContextCache;

describe('generateServerAwait', () => {
  it('renders the content, the @loading and the @error through functions of their own, named like the client ones, the @error declaring the error it reads', () => {
    const node = parseTemplate('@await (user, posts()) { <b></b> } @loading { <s></s> } @error (failure) { <i>{ failure }</i> }')[0] as AwaitNode;

    const { pieces, functionsToProcess } = generateServerAwait(node, { id: 'ul0', tag: 'ul' }, '2', new GeneratorContext(cache));

    expect(pieces).toEqual([{ statement: '_ssrAwait(out, context, [this.user, this.posts()], ul0__await2, ul0__loading2, ul0__error2);' }]);
    expect([...functionsToProcess!.keys()]).toEqual(['ul0__await2', 'ul0__loading2', 'ul0__error2']);
    expect(functionsToProcess!.get('ul0__await2')).toMatchObject({ fn: { node, parent: { id: 'ul0__await2', tag: 'ul' } }, args: ['out', 'parentContext'] });
    expect(functionsToProcess!.get('ul0__loading2')).toMatchObject({ fn: { node: node.loading, parent: { id: 'ul0__loading2', tag: 'ul' } }, args: ['out', 'parentContext'] });

    const error = functionsToProcess!.get('ul0__error2')!;
    expect(error).toMatchObject({ fn: { node: node.error, parent: { id: 'ul0__error2', tag: 'ul' }, precode: 'context[5] = error;' }, args: ['out', 'parentContext', 'error'] });
    expect(error.fn.context.getIdentifierKind('failure')).toBe('variable');
  });

  it('passes null for the branches the block lacks, and neither declares nor keeps an error its content does not read', () => {
    const node = parseTemplate('@await (user) { a } @error (failure) { <i>failure</i> }')[0] as AwaitNode;

    const { pieces, functionsToProcess } = generateServerAwait(node, { id: 'root', tag: undefined }, '0', new GeneratorContext(cache));
    const { fn, args } = functionsToProcess!.get('error0')!;

    expect(pieces).toEqual([{ statement: '_ssrAwait(out, context, [this.user], await0, null, error0);' }]);
    expect(fn.context.hasIdentifier('failure')).toBe(false);
    expect(fn.precode).toBeUndefined();
    expect(args).toEqual(['out', 'parentContext', 'error']);
    expect(generateServerAwait(parseTemplate('@await (user) { a }')[0] as AwaitNode, { id: 'root', tag: undefined }, '0', new GeneratorContext(cache)).pieces).toEqual([{ statement: '_ssrAwait(out, context, [this.user], await0, null, null);' }]);
  });

  it('tells _ssrAwait the last node of its parent, written without closing marker, its branches ending where the parent does', () => {
    const node = parseTemplate('@await (user) { a } @loading { b } @error { c }')[0] as AwaitNode;

    const { pieces, functionsToProcess } = generateServerAwait(node, { id: 'td0', tag: 'td', end: true }, '0', new GeneratorContext(cache), undefined, true);

    expect(pieces).toEqual([{ statement: '_ssrAwait(out, context, [this.user], td0__await0, td0__loading0, td0__error0, true);' }]);
    expect(functionsToProcess!.get('td0__await0')!.fn.parent).toEqual({ id: 'td0__await0', tag: 'td', end: true });
    expect(functionsToProcess!.get('td0__loading0')!.fn.parent).toEqual({ id: 'td0__loading0', tag: 'td', end: true });
    expect(functionsToProcess!.get('td0__error0')!.fn.parent).toEqual({ id: 'td0__error0', tag: 'td', end: true });
  });
});
