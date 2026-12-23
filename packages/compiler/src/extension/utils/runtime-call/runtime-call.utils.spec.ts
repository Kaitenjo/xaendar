import { type CallExpression, type Identifier, isCallExpression } from 'typescript';
import { describe, expect, it } from 'vitest';
import { compile } from '../../../compile/compile';
import type { ASTNode } from '../../../parser/types/ast.type';
import type { AttributeNode } from '../../../parser/types/nodes/attribute-node.type';
import { ASTNodeType } from '../../../parser/types/node.enum';
import { validateExpression } from '../../../parser/utils/expression-validator/expression-validator';
import { ComponentPropertyMetadata } from '../../../type-checker/models/component-property-metadata/component-property-metadata.model';
import type { ContextCache } from '../../../types/context-cache.type';
import { forEachExpressionChild } from '../../../utils/expression-children/expression-children.utils';
import { collectReads } from '../../../utils/expression-reads/expression-reads.utils';
import { walkTemplate } from '../../../utils/template-walker/template-walker.utils';
import { createRegistry } from '../create-registry/create-registry.utils';
import { defineExtension } from '../define-extension/define-extension.utils';
import { EXTENSION_API_VERSION } from '../../../costants/extension-api-version.constant';
import { createRuntimeCall, getRuntimeHelper } from './runtime-call.utils';

const SPAN = { start: 0, end: 5 };

/**
 * An extension writing `_shout(…)` in place of the static value of every attribute, and of the interpolation `{ content }`:
 * its arguments are the ones the options give, the text of the attribute by default.
 */
const shouting = defineExtension({
  name: '@acme/shout',
  apiVersion: EXTENSION_API_VERSION,
  transform: (ast, { options }) => {
    const args = (options as { args?: readonly string[] }).args;
    const shout = (attribute: AttributeNode): void => {
      if (typeof attribute.value === 'string') {
        attribute.value = { ...createRuntimeCall({ module: '@acme/shout/runtime', name: '_shout' }, args ?? [`'${attribute.value}'`], attribute.span), replacesText: true };
      }
    };
    walkTemplate(ast, [], { attribute: shout });
    return ast.map((node): ASTNode => node.type === ASTNodeType.Interpolation ? createRuntimeCall({ module: '@acme/shout/runtime', name: '_whisper' }, args ?? [], node.span) : node);
  }
});

const cache = {
  getOrInsert: () => Promise.resolve({
    type: 'component',
    selector: 'x-card',
    properties: new Map([
      ['size', new ComponentPropertyMetadata('size', 'number', { attribute: 'data-size' })],
      ['label', new ComponentPropertyMetadata('text', 'string')]
    ])
  }),
  getImport: () => Promise.reject(new Error('No import')),
  set: () => undefined
} as unknown as ContextCache;

/**
 * Compiles a template with the extension.
 */
const build = (template: string, args?: readonly string[]) => compile(template, { signals: ['_shout', 'count'], cache, extensions: createRegistry([shouting]), extensionOptions: { '@acme/shout': { args } } });

describe('createRuntimeCall', () => {
  it('gives the interpolation calling the function, whose name alone is the one of the module', () => {
    const helper = { module: '@acme/shout/runtime', name: '_shout' };
    const { type, expression, span } = createRuntimeCall(helper, ['_shout', '1 + 1'], SPAN);
    const { expression: callee, arguments: [first] } = expression as CallExpression;

    expect(type).toBe(ASTNodeType.Interpolation);
    expect(span).toBe(SPAN);
    expect(isCallExpression(expression)).toBe(true);
    expect(expression.getText()).toBe('_shout(_shout, 1 + 1)');
    expect(getRuntimeHelper(callee as Identifier)).toBe(helper);
    expect(getRuntimeHelper(first as Identifier)).toBeUndefined();
    expect(getRuntimeHelper(validateExpression('_shout').node as Identifier)).toBeUndefined();
  });

  it('rejects an argument a template cannot hold', () => {
    expect(() => createRuntimeCall({ module: 'm', name: '_shout' }, ['a = 1'], SPAN)).toThrow();
  });
});

describe('the code of a template holding the call of an extension', () => {
  it('imports the function once and calls it in a binding, whatever the component names alike', async () => {
    const code = await build('<p title="Hi" lang="it"></p>');

    expect(code.match(/import .*/g)).toEqual(['import { _shout } from \'@acme/shout/runtime\';']);
    expect(code).toContain('return _shout(\'Hi\');');
    expect(code).toContain('setter: _setReactiveProperty');
    expect(code).not.toContain('this._shout');
  });

  it('imports the functions of a module together, also the ones of the content', async () => {
    const code = await build('{ content }<p title="Hi"></p>');

    expect(code).toContain('import { _whisper, _shout } from \'@acme/shout/runtime\';');
    expect(code).toContain('_whisper()');
  });

  it('resolves the arguments in the scope of the node: the members, and the variables of the template', async () => {
    const code = await build('@for (item of items; track item) { <p title="Hi"></p> }', ['item', 'count()', '_shout']);

    expect(code).toContain('return _shout(_read(context, 0, 5), this.count(), this._shout);');
    expect(code.match(/import .*/g)).toHaveLength(1);
  });

  it('imports nothing for a template holding none', async () => {
    expect(await build('<p></p>')).toBe(await compile('<p></p>', { signals: [], cache }));
  });

  it('gives an input an attribute writes the text through that attribute, as the static one, and any other input the value', async () => {
    const code = await build('<x-card size="3" label="Hi"></x-card>');

    expect(code).toContain('import { _setExpressionAttributeInput, _setReactiveAttributeInput } from \'@xaendar/core\';');
    expect(code).toMatch(/name: 'data-size',\s+value: x_card0\$data_size,\s+setter: _setReactiveAttributeInput,\s+update: _setExpressionAttributeInput/);
    expect(code).toMatch(/name: 'text',\s+value: x_card0\$text,\s+setter: _setReactiveInput/);
  });

  it('removes the attribute when its branch is no longer selected', async () => {
    const code = await build('<x-card @if (count()) { size="3" }></x-card>');

    expect(code).toContain('setter: _setReactiveAttributeInput');
    expect(code).toContain('unbind: _removeAttributeInput');
  });

  it('writes a text no signal changes once', async () => {
    const constant = defineExtension({
      name: '@acme/constant',
      apiVersion: EXTENSION_API_VERSION,
      transform: ast => {
        walkTemplate(ast, [], { attribute: attribute => attribute.value = { type: ASTNodeType.Interpolation, expression: validateExpression('\'4\'').node, span: attribute.span, replacesText: true } });
        return ast;
      }
    });
    const code = await compile('<x-card size="3"></x-card>', { signals: [], cache, extensions: createRegistry([constant]), extensionOptions: { '@acme/constant': {} } });

    expect(code).toContain('import { _setExpressionAttributeInput } from \'@xaendar/core\';');
    expect(code).toContain('setter: _setExpressionAttributeInput');
  });
});

/**
 * An extension giving each interpolation of the template to `_shout`, in the place of `__0` in the argument its options
 * write.
 */
const holding = defineExtension({
  name: '@acme/holding',
  apiVersion: EXTENSION_API_VERSION,
  transform: (ast, { options }) => {
    const { arg, deferred } = options as { arg: string, deferred?: boolean };
    const hold = (nodes: ASTNode[]): void => {
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i];
        if (node.type === ASTNodeType.Interpolation) {
          nodes[i] = createRuntimeCall({ module: '@acme/shout/runtime', name: '_shout' }, [arg], node.span, { __0: { expression: node.expression, deferred } });
        } else if ('children' in node) {
          hold(node.children as ASTNode[]);
        }
      }
    };
    hold(ast);
    return ast;
  }
});

describe('the expressions of the template a call holds', () => {
  const buildHolding = (template: string, arg: string, deferred?: boolean) =>
    compile(template, { signals: ['count', '__1'], cache, extensions: createRegistry([holding]), extensionOptions: { '@acme/holding': { arg, deferred } } });

  it.each<[string, string, string, boolean | undefined, string]>([
    ['the value of the expression', '{ user().name }', '__0', false, '_shout(this.user().name)'],
    ['inside what the argument writes', '{ count() }', '[1, __0, { a: __0 }]', undefined, '_shout([1, this.count(), { a: this.count() }])'],
    ['a function evaluating it', '{ count() }', '{ \'a\': __0 }', true, '_shout({ \'a\': () => this.count() })'],
    ['a function giving an object', '{ { a: count() } }', '__0', true, '_shout(() => ({ a: this.count() }))'],
    ['the names given alone', '{ a }', '[__0, __1, a.__0]', undefined, '_shout([this.a, this.__1, this.a.__0])'],
    ['a constant', '{ 1 }', '__0', undefined, '_shout(1)']
  ])('writes %s', async (_name, template, arg, deferred, expected) => {
    expect(await buildHolding(template, arg, deferred)).toContain(`return ${expected};`);
  });

  it('reads the variables of the template the expression does', async () => {
    const code = await buildHolding('@for (item of items; track item) { <p>{ item } { $index }</p> }', '{ a: __0 }', true);

    expect(code).toContain('return _shout({ a: () => _read(context, 0, 5) });');
    expect(code).toMatch(/return _shout\(\{ a: \(\) => _read\(context, 0, \d\) \}\);[^]*return _shout\(\{ a: \(\) => _read\(context, 0, \d\) \}\);/);
    expect(code).toContain('used: [\'item\', \'$index\']');
  });

  it('keeps the place of the expression in the template, for the errors and the source map', () => {
    const { node } = validateExpression('a + b');
    const { expression } = createRuntimeCall({ module: 'm', name: '_shout' }, ['[__0]'], SPAN, { __0: { expression: node } });
    const reads = collectReads(expression);

    expect(reads.map(({ text }) => text)).toEqual(['_shout', 'a', 'b']);
    const children = new Array<string>();
    forEachExpressionChild(node, child => void children.push(child.getText()));
    expect(children).toEqual(['a', '+', 'b']);
    expect(reads[1].parent).toBe(node);
  });
});
