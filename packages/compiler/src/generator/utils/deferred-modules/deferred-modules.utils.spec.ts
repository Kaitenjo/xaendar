import { describe, expect, it } from 'vitest';
import { Lexer } from '../../../lexer/lexer/lexer';
import { Parser } from '../../../parser/parser/parser';
import type { ASTNode } from '../../../parser/types/ast.type';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { HydrateNode } from '../../../parser/types/nodes/hydrate-node.type';
import type { ContextCache } from '../../../types/context-cache.type';
import { GeneratorContext } from '../../context/context';
import { getDeferredModules } from './deferred-modules.utils';

const parse = (template: string) => new Parser(template, new Lexer(template).tokenize()).parse();

/**
 * A generator context whose cache declares each component in the module its tag names, `<a-b>` in `/src/a.ts`, each
 * directive in the module its selector names, `@@tip` in `/src/directives/tip.ts`, and the tag `<dir-x>` as a directive.
 */
const contextWithModules = () => {
  const cache: ContextCache = {
    getOrInsert: async selector => {
      const directive = selector.startsWith('@@');
      const fileName = directive ? `/src/directives/${selector.slice(2)}.ts` : `/src/${selector.split('-')[0]}.ts`;
      return { type: directive || selector === 'dir-x' ? 'directive' : 'component', modulePath: fileName } as never;
    },
    getImport: () => Promise.reject(new Error('No import')),
    set: () => undefined
  };
  return new GeneratorContext(cache);
};

/**
 * Finds the `@hydrate` nodes of a template, in the order they are written, nested ones included.
 */
const hydrateNodes = (nodes: readonly ASTNode[], found = new Array<HydrateNode>()): HydrateNode[] => {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.type === ASTNodeType.Hydrate) {
      found.push(node);
    }
    if ('children' in node && Array.isArray(node.children)) {
      hydrateNodes(node.children as ASTNode[], found);
    }
  }

  return found;
};

describe('getDeferredModules', () => {
  it('finds the modules of the components only the content of a @hydrate renders, once each', async () => {
    const nodes = parse('<a-x></a-x><dir-x></dir-x>@hydrate (idle) { <b-x></b-x><b-y></b-y><c-x></c-x><a-y></a-y> }');
    const [hydrate] = hydrateNodes(nodes);

    expect(await getDeferredModules(nodes, contextWithModules())).toEqual(new Map([[hydrate, ['/src/b.ts', '/src/c.ts']]]));
  });

  it('leaves to the template the modules of the components it renders after a @hydrate too, and the tags naming directives', async () => {
    const nodes = parse('@hydrate (visible) { <b-x></b-x><c-x></c-x><dir-x></dir-x> }<b-y></b-y>');
    const [hydrate] = hydrateNodes(nodes);

    expect(await getDeferredModules(nodes, contextWithModules())).toEqual(new Map([[hydrate, ['/src/c.ts']]]));
  });

  it('counts the content of a @client in the @hydrate holding it, not its @placeholder, which the browser does not render', async () => {
    const nodes = parse('@hydrate (idle) { @client { <b-x></b-x> } @placeholder { <c-x></c-x> } }');
    const [hydrate] = hydrateNodes(nodes);

    expect(await getDeferredModules(nodes, contextWithModules())).toEqual(new Map([[hydrate, ['/src/b.ts']]]));
  });

  it('counts the content of a @try and of its @catch in the @hydrate holding them', async () => {
    const nodes = parse('@hydrate (idle) { @try { <b-x></b-x> } @catch (error) { <c-x></c-x> } }');
    const [hydrate] = hydrateNodes(nodes);

    expect(await getDeferredModules(nodes, contextWithModules())).toEqual(new Map([[hydrate, ['/src/b.ts', '/src/c.ts']]]));
  });

  it('counts the content of an @await, of its @loading and of its @error in the @hydrate holding them', async () => {
    const nodes = parse('@hydrate (idle) { @await (user) { <b-x></b-x> } @loading { <c-x></c-x> } @error { <d-x></d-x> } } @await (user) { <e-x></e-x> }');
    const [hydrate] = hydrateNodes(nodes);

    expect(await getDeferredModules(nodes, contextWithModules())).toEqual(new Map([[hydrate, ['/src/b.ts', '/src/c.ts', '/src/d.ts']]]));
  });

  it('finds the modules of the components only the content of a @defer renders, leaving the ones of the blocks following it to the template', async () => {
    const nodes = parse('@defer (idle) { <b-x></b-x><a-y></a-y> } @placeholder { <a-x></a-x> } @loading { <c-x></c-x> } @error { <d-x></d-x> }');
    const [defer] = nodes;

    expect(await getDeferredModules(nodes, contextWithModules())).toEqual(new Map([[defer, ['/src/b.ts']]]));
  });

  it('leaves the blocks following a @defer inside a @hydrate to the @hydrate, and the content of the @defer to it', async () => {
    const nodes = parse('@hydrate (idle) { @defer (idle) { <b-x></b-x> } @placeholder { <c-x></c-x> } @defer (idle) { } }');
    const [hydrate] = nodes;
    const defer = (hydrate as HydrateNode).children.find(({ type }) => type === ASTNodeType.Defer)!;

    expect(await getDeferredModules(nodes, contextWithModules())).toEqual(new Map<ASTNode, string[]>([[hydrate, ['/src/c.ts']], [defer, ['/src/b.ts']]]));
  });

  it('leaves the components of a @hydrate inside another one to the inner one, through every block', async () => {
    const template = [
      '@hydrate (idle) {',
      '  <p><b-x></b-x></p>',
      '  @if (a) { <c-x></c-x> } @else if (b) { <d-x></d-x> } @else { <e-x></e-x> }',
      '  @for (item of items; track item) { <f-x></f-x> }',
      '  @switch (a) { @case (1) { <g-x></g-x> } @default { <h-x></h-x> } }',
      '  <template row()><i-x></i-x></template>',
      '  { text } @let total = 1; @render row()',
      '  @hydrate (load) { <j-x></j-x><b-y></b-y> }',
      '}'
    ].join('\n');
    const nodes = parse(template);
    const [outer, inner] = hydrateNodes(nodes);

    expect(await getDeferredModules(nodes, contextWithModules())).toEqual(new Map([
      [outer, ['/src/b.ts', '/src/c.ts', '/src/d.ts', '/src/e.ts', '/src/f.ts', '/src/g.ts', '/src/h.ts', '/src/i.ts']],
      [inner, ['/src/j.ts', '/src/b.ts']]
    ]));
  });

  it('finds the modules of the custom and structural directives only the content applies, leaving the others to the template', async () => {
    const nodes = parse('<p @@tip></p>@defer { <p @@tip @@glow *shown(when="{ a }")></p> <b-x @@glow></b-x> } @placeholder { <i *hidden></i> }');
    const [defer] = nodes.filter(({ type }) => type === ASTNodeType.Defer);

    expect(await getDeferredModules(nodes, contextWithModules())).toEqual(new Map([[defer, ['/src/directives/glow.ts', '/src/directives/shown.ts', '/src/b.ts']]]));
  });

  it('leaves to the template the directives a conditional binding applies outside of the blocks, at any depth, and finds the ones only the content applies that way', async () => {
    const nodes = parse([
      '<p @if (a) { @@tip } @else { @switch (b) { @case (1) { *shown } } }></p>',
      '@defer { <p @@tip *shown></p><i @if (c) { @@glow }></i> }'
    ].join(''));
    const [defer] = nodes.filter(({ type }) => type === ASTNodeType.Defer);

    expect(await getDeferredModules(nodes, contextWithModules())).toEqual(new Map([[defer, ['/src/directives/glow.ts']]]));
  });

  it('leaves the custom elements of other libraries to the template', async () => {
    const context = contextWithModules();
    context.addCustomElementPatterns('sl-*');
    const nodes = parse('@hydrate (idle) { <sl-button></sl-button> }');

    expect(await getDeferredModules(nodes, context)).toBeUndefined();
  });

  it('finds none without a @hydrate', async () => {
    expect(await getDeferredModules(parse('<a-x></a-x>'), contextWithModules())).toBeUndefined();
  });
});

describe('getDeferredModules with compiled libraries', () => {
  it('loads a component of a compiled library by the path of its package', async () => {
    const cache: ContextCache = {
      getOrInsert: async selector => ({ type: 'component', modulePath: `/app/node_modules/@acme/ui/${selector}.d.ts`, importPath: `@acme/ui/${selector}` }) as never,
      getImport: () => Promise.reject(new Error('No import')),
      set: () => undefined
    };
    const nodes = parse('@hydrate (idle) { <ui-card></ui-card> }');
    const [hydrate] = hydrateNodes(nodes);

    expect(await getDeferredModules(nodes, new GeneratorContext(cache))).toEqual(new Map([[hydrate, ['@acme/ui/ui-card']]]));
  });
});
