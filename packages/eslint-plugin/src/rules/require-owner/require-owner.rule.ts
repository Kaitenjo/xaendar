import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getXaendarImport, isComponentType } from '../../utils/reactive-functions/reactive-functions.utils';
import { unwrap } from '../../utils/signal-types/signal-types.utils';

/**
 * The functions asking for an owner, with the position of their options.
 */
const OPTIONS_POSITIONS: ReadonlyMap<string | undefined, number> = new Map([['resource', 2], ['watch', 2], ['httpRequest', 1]]);

/**
 * Reports, in a component or in a directive, what its destruction does not stop: the imported `effect()`, which has no
 * owner, and a `resource()`, an `httpRequest()` or a `watch()` given `owner: null`. A missing owner is an error of TypeScript.
 */
export const requireOwner = createRule({
  name: 'require-owner',
  meta: {
    type: 'problem',
    docs: { description: 'Require the effects, the watches and the resources of a component or of a directive to end with it' },
    messages: {
      effect: 'This effect outlives the component or the directive creating it, and goes on running once it is destroyed. Create it with this.effect(…), which the destruction stops.',
      owner: 'With owner: null this {{name}} outlives the component or the directive creating it. Give it the owner, owner: this, whose destruction stops it.',
      useThisEffect: 'Create it with this.effect().',
      useThis: 'Give it owner: this.'
    },
    hasSuggestions: true,
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    return {
      CallExpression(call) {
        const name = getXaendarImport(call.callee, services);
        const node = name === 'effect' ? call.callee : getNullOwner(call.arguments[OPTIONS_POSITIONS.get(name) ?? -1]);
        const component = node && getComponent(call, services);
        if (!component) {
          return;
        }

        const [messageId, suggestion, text] = name === 'effect' ? ['effect', 'useThisEffect', 'this.effect'] as const : ['owner', 'useThis', 'this'] as const;
        context.report({
          node,
          messageId,
          data: { name },
          suggest: component.isThis ? [{ messageId: suggestion, fix: fixer => fixer.replaceText(node, text) }] : []
        });
      }
    };
  }
});

/**
 * Gives the `null` written as the owner in the options of a call.
 *
 * @param options - The argument of the options.
 * @returns The `null`, `undefined` for any other owner, one a spread may replace, or options written elsewhere.
 */
function getNullOwner(options: TSESTree.CallExpressionArgument | undefined): TSESTree.Node | undefined {
  const literal = options && unwrap(options);
  if (literal?.type !== AST_NODE_TYPES.ObjectExpression) {
    return undefined;
  }

  const owner = literal.properties.findLast(property => property.type === AST_NODE_TYPES.SpreadElement || isOwner(property));
  return owner?.type === AST_NODE_TYPES.Property && owner.value.type === AST_NODE_TYPES.Literal && owner.value.raw === 'null' ? owner.value : undefined;
}

/**
 * Tells whether a property of the options is the owner.
 *
 * @param property - The property.
 * @returns `true` for `owner` and `'owner'`.
 */
function isOwner({ key, computed }: TSESTree.Property): boolean {
  return !computed && (key.type === AST_NODE_TYPES.Identifier ? key.name : (key as TSESTree.Literal).value) === 'owner';
}

/**
 * Finds the component, or the directive, whose instances run a piece of code: the class around it, when the code is in a
 * member of its instances.
 *
 * @param code - The code.
 * @param services - The source and the types.
 * @returns Whether `this` is the component in the code, `undefined` when no component runs it.
 */
function getComponent(code: TSESTree.Node, services: RuleServices): { readonly isThis: boolean } | undefined {
  let isThis = true;
  for (let node = code; node.parent; node = node.parent) {
    const { parent } = node;
    if (parent.type === AST_NODE_TYPES.ClassBody) {
      const isStatic = node.type === AST_NODE_TYPES.StaticBlock || (node as TSESTree.PropertyDefinition).static;
      return !isStatic && isComponent(parent.parent, services) ? { isThis } : undefined;
    }

    // The function of a method is the value of the member; any other one has a `this` of its own
    if (node.type === AST_NODE_TYPES.FunctionDeclaration || node.type === AST_NODE_TYPES.FunctionExpression && parent.type !== AST_NODE_TYPES.MethodDefinition) {
      isThis = false;
    }
  }

  return undefined;
}

/**
 * Tells whether a class is a component or a directive.
 *
 * @param node - The class.
 * @param services - The source and the types.
 * @returns `true` when its instances extend `CustomElement` or `CustomDirective`.
 */
function isComponent(node: TSESTree.Node, { types }: RuleServices): boolean {
  const { symbol } = types.getTypeAtLocation(node);
  return isComponentType(types.program.getTypeChecker().getDeclaredTypeOfSymbol(symbol));
}
