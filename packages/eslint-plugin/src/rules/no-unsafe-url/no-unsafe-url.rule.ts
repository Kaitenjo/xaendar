import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import { isArrayLiteralExpression, isObjectLiteralExpression, isPropertyAssignment, isPropertyDeclaration, isSatisfiesExpression, isStringLiteralLike, isVariableDeclaration, type Node, type TemplateLiteralType, type Type, TypeFlags } from 'typescript';
import type { RuleServices } from '../../types/rule-services.type';
import { resolveConstant } from '../../utils/constant/constant.utils';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getXaendarImport } from '../../utils/reactive-functions/reactive-functions.utils';
import { getConstituents, getPropertyName } from '../../utils/signal-types/signal-types.utils';

/**
 * The start of a `data:` URL whose type is settled and runs no code: neither a document nor a script. Without one it is a text.
 */
const DATA = /data:(?![^;,]*(?:html|script|svg|xml|xsl))(?:[\w.+-]+\/[\w.+-]+)?[;,]/.source;

/**
 * The start of a URL running no code, whatever follows: such a `data:`, any scheme but the ones running code, a relative URL.
 */
const NO_CODE = new RegExp(`^(?:${DATA}|(?!(?:data|javascript|vbscript):)[a-z][a-z\\d+.-]*:|[^:]*[/?#])`, 'i');

/**
 * The start of a URL what follows cannot take to another origin: an origin with what ends it, a path of the site, a scheme
 * without an origin running no code, such a `data:`.
 */
const SETTLED_ORIGIN = new RegExp(`^(?:${DATA}|(?!(?:https?|data|javascript|vbscript):)[a-z][a-z\\d+.-]*:|(?:https?:)?//[^/?#\\\\]+[/?#]|/[^/\\\\\\s]|[?#]|[^\\s:/?#\\\\]+[/?#])`, 'i');

/**
 * The start of a URL with a scheme or an origin of its own, which the base of `new URL()` does not change.
 */
const ABSOLUTE = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;

/**
 * The code naming an origin the application is given by its build, or the one of its page, or its scheme.
 */
const OWN_ORIGIN = /^(?:import\.meta\.(?:env\b.+|url)|(?:(?:globalThis|self|window)\.)?(?:document\.baseURI|(?:document\.)?location\.(?:href|origin|protocol)))$/;

/**
 * What stands for one of them.
 */
const ANY_ORIGIN = 'https://own.invalid';

/**
 * What the code tells of a text.
 */
type Start = {
  /**
   * The text, up to the first part known only at run time.
   */
  readonly text: string;
  /**
   * Whether it is all of it.
   */
  readonly whole: boolean;
};

/**
 * What the code tells nothing of.
 */
const UNKNOWN: Start = { text: '', whole: false };

/**
 * Reports `trustUrl` given a URL that may run code, and `trustResourceUrl` given one that may load from any origin, as far
 * as the code tells: the first turns off the check of the code alone, the second the one of the origin too. An address
 * the server gives is reported as well, as `trustHtml` is for its HTML: the code does not tell where it comes from.
 */
export const noUnsafeUrl = createRule({
  name: 'no-unsafe-url',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow trusting a URL whose start is not written in the code' },
    messages: {
      trustUrl: 'trustUrl() turns off the check of the URL, whatever it holds: one written by a user can run its code in the page (javascript:). Bind the URL as it is, which is checked, or write its start in the code, with a scheme that runs none (https:, data:text/csv,).',
      trustResourceUrl: 'trustResourceUrl() loads the URL into the page, whatever its origin. Write its origin in the code, with the / after it, or bind the URL as it is and list its origin in "trustedOrigins" of xaendar.json.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    return {
      CallExpression(node) {
        const name = getXaendarImport(node.callee, services);
        if ((name === 'trustUrl' || name === 'trustResourceUrl') && node.arguments.length && !isSafeUrl(node.arguments[0], name === 'trustUrl' ? NO_CODE : SETTLED_ORIGIN, services, new Set())) {
          context.report({ node: node.arguments[0], messageId: name });
        }
      }
    };
  }
});

/**
 * Tells whether a URL is written in the code, at least the start that matters.
 *
 * @param node - The expression of the URL.
 * @param start - The start that is enough.
 * @param services - The source and the types.
 * @param followed - The expressions looked at so far, each once: a constant may name itself.
 * @returns `false` when it may hold anything.
 */
function isSafeUrl(node: TSESTree.Node, start: RegExp, services: RuleServices, followed: Set<TSESTree.Node>): boolean {
  const value = resolveConstant(node, services);
  if (followed.has(value)) {
    return true;
  }

  followed.add(value);
  switch (value.type) {
    case AST_NODE_TYPES.LogicalExpression:
      return isSafeUrl(value.left, start, services, followed) && isSafeUrl(value.right, start, services, followed);
    case AST_NODE_TYPES.ConditionalExpression:
      return isSafeUrl(value.consequent, start, services, followed) && isSafeUrl(value.alternate, start, services, followed);
    default: {
      const { text, whole } = getStart(value, services, new Set());
      return whole || start.test(text);
    }
  }
}

/**
 * Reads the start of a text the code writes.
 *
 * @param node - The expression of the text.
 * @param services - The source and the types.
 * @param followed - The expressions read so far, each once: a constant may name itself.
 * @returns The start, empty when the code tells nothing of it.
 */
function getStart(node: TSESTree.Node, services: RuleServices, followed: Set<TSESTree.Node>): Start {
  const value = resolveConstant(node, services);
  const types = getConstituents(services.types.getTypeAtLocation(value));
  // Any of the texts of a union is written in the code, and a number holds nothing that ends an origin
  if (types.every(type => type.isStringLiteral() || type.flags & TypeFlags.NumberLike)) {
    return { text: types[0].isStringLiteral() ? types[0].value : '0', whole: true };
  }

  if (followed.has(value)) {
    return UNKNOWN;
  }

  followed.add(value);
  switch (value.type) {
    case AST_NODE_TYPES.MemberExpression: {
      if (OWN_ORIGIN.test(services.sourceCode.getText(value))) {
        return { text: getPropertyName(value) === 'protocol' ? 'https:' : ANY_ORIGIN, whole: true };
      }

      // A property of an object of the code: `config.maps`
      const text = getWrittenText(services.types.getSymbolAtLocation(value)?.valueDeclaration);
      if (text) {
        return { text, whole: true };
      }

      return getPropertyName(value) === 'href' ? getStart(value.object, services, followed) : UNKNOWN;
    }

    case AST_NODE_TYPES.CallExpression: {
      if (value.callee.type === AST_NODE_TYPES.Identifier && value.callee.name === 'String' && value.arguments.length) {
        return getStart(value.arguments[0], services, followed);
      }

      const name = value.callee.type === AST_NODE_TYPES.MemberExpression ? getPropertyName(value.callee) : undefined;
      if (name === 'createObjectURL') {
        return { text: 'blob:', whole: false };
      }

      return name === 'toString' || name === 'toJSON' ? getStart((value.callee as TSESTree.MemberExpression).object, services, followed) : UNKNOWN;
    }

    // `new URL('/embed', MAPS)`, to which the code may add a query later
    case AST_NODE_TYPES.NewExpression: {
      const [path, base] = value.callee.type === AST_NODE_TYPES.Identifier && value.callee.name === 'URL' ? value.arguments : [];
      const start = path ? getStart(path, services, followed) : UNKNOWN;
      if (!base || ABSOLUTE.test(start.text) || !start.whole && !SETTLED_ORIGIN.test(start.text)) {
        return start;
      }

      const { text, whole } = getStart(base, services, followed);
      return { text: whole ? `${text}/` : text, whole: false };
    }

    case AST_NODE_TYPES.TemplateLiteral:
      return join(value.quasis.flatMap(({ value: { cooked } }, i) => [cooked!, ...value.expressions.slice(i, i + 1)]), services, followed);
    case AST_NODE_TYPES.BinaryExpression:
      return value.operator === '+' ? join([value.left, value.right], services, followed) : UNKNOWN;
    default: {
      // A parameter may ask for its start: `url: `https://maps.example.com/${string}``
      const [type] = types;
      return types.length === 1 && isTemplateLiteralType(type) ? { text: type.texts[0], whole: false } : UNKNOWN;
    }
  }
}

/**
 * Tells whether a type is the one of the texts with a given start, or end.
 *
 * @param type - The type.
 * @returns `true` for a type such as `` `https://${string}` ``.
 */
function isTemplateLiteralType(type: Type): type is TemplateLiteralType {
  return (type.flags & TypeFlags.TemplateLiteral) !== 0;
}

/**
 * Gives the text a property has in the object of the code declaring it, `const config = { maps: 'https://…' }`. The first
 * value given to a signal (`signal({ url: '…' })`), or to any other function, tells nothing of the next ones.
 *
 * @param declaration - The declaration of the property.
 * @returns The text, `undefined` when the property is declared anywhere else, or holds no constant text. An empty one is
 *   written to be replaced.
 */
function getWrittenText(declaration: Node | undefined): string | undefined {
  if (!declaration || !isPropertyAssignment(declaration) || !isStringLiteralLike(declaration.initializer)) {
    return undefined;
  }

  let holder: Node = declaration.parent;
  while (isObjectLiteralExpression(holder) || isArrayLiteralExpression(holder) || isPropertyAssignment(holder) || isSatisfiesExpression(holder)) {
    holder = holder.parent;
  }

  return isVariableDeclaration(holder) || isPropertyDeclaration(holder) ? declaration.initializer.text : undefined;
}

/**
 * Reads the start of a text made of parts.
 *
 * @param parts - The parts, texts and expressions.
 * @param services - The source and the types.
 * @param followed - The expressions read so far.
 * @returns The start, up to the first part the code does not tell.
 */
function join(parts: readonly (string | TSESTree.Node)[], services: RuleServices, followed: Set<TSESTree.Node>): Start {
  let text = '';
  for (const part of parts) {
    const start = typeof part === 'string' ? { text: part, whole: true } : getStart(part, services, followed);
    text += start.text;
    if (!start.whole) {
      return { text, whole: false };
    }
  }

  return { text, whole: true };
}
