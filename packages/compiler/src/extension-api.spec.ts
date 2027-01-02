import { describe, expect, it } from 'vitest';
import * as extensionApi from '@xaendar/compiler/extension';
import * as publicApi from '@xaendar/compiler';

describe('@xaendar/compiler/extension', () => {
  it('exports what an extension builds on', () => {
    expect(Object.keys(extensionApi)).toEqual(expect.arrayContaining([
      'findClosing',
      'splitTopLevel',
      'EXTENSION_API_VERSION', 'defineExtension', 'createRegistry', 'ExtensionRegistry', 'getNodeScopes', 'toBranchNode', 'getRuntimeImports', 'getRuntimeImportLines',
      'ASTNodeType', 'TokenType', 'LexerState', 'LexerCursor', 'ParserCursor', 'parseBlockChildren', 'parseExtensionBlock', 'validateExpression',
      'TypeCheckContext', 'typeCheckScope', 'line', 'mapped', 'plain', 'indentLines', 'mappedExpression',
      'findContentStart', 'findContentEnd', 'GeneratorContext', 'getBlockIdentifier', 'allocateBlockSlot', 'appendBlockPosition', 'appendContainer', 'getContentAnchor', 'resolveExpression', 'declareExpression', 'toObjectLiteral', 'readsName'
    ]));
  });

  it('shares its classes with the public API, which the compiler of a project and its extensions use together', () => {
    expect(extensionApi.ExtensionRegistry).toBe(publicApi.ExtensionRegistry);
    expect(extensionApi.GeneratorContext).toBe(publicApi.GeneratorContext);
    expect(extensionApi.createRegistry).toBe(publicApi.createRegistry);
  });
});
