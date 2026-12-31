import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/utils';
import { findVariable } from '@typescript-eslint/utils/ast-utils';
import { getParserServices } from '@typescript-eslint/utils/eslint-utils';
import type { RuleServices } from '../../types/rule-services.type';
import { createRule } from '../../utils/create-rule/create-rule.utils';
import { getHtmlValues } from '../../utils/html-values/html-values.utils';
import { getXaendarImport } from '../../utils/reactive-functions/reactive-functions.utils';
import { getConstituents, unwrap } from '../../utils/signal-types/signal-types.utils';

/**
 * The types whose values hold no HTML, or HTML that was checked.
 */
const SAFE_TYPES = /^(?:bigint|boolean|false|number|SafeHtml|true|TrustedHTML|-?[\d.]+)$/;

/**
 * The name of what is called, with the object in front for the functions of the platform escaping a text for something else
 * (`CSS.escape`, `RegExp.escape`).
 */
const CALLED_NAME = /(?:\b(?:CSS|RegExp)\.)?[\w$]*$/;

/**
 * Where a word of a name ends: `escapeHTMLText`, `escape_html`.
 */
const WORD_END = /[^A-Za-z]+|(?<=[a-z])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/;

/**
 * The words of a name telling that a function cleans a text for something that is not HTML: `escapeRegExp`, `sanitizeUrl`,
 * `sanitizeFileName`.
 */
const OTHER_TEXTS: ReadonlySet<string> = new Set([
  'css', 'csv', 'file', 'filename', 'json', 'markdown', 'path', 'reg', 'regex', 'regexp', 'selector', 'shell', 'sql', 'uri', 'url'
]);

/**
 * The words turning the one after them into its opposite: `unEscapeHtml`, `skipSanitize`, `noEscape`.
 */
const NEGATIONS: ReadonlySet<string | undefined> = new Set(['bypass', 'no', 'non', 'not', 'skip', 'un', 'without']);

/**
 * Reports HTML the page is given as it is, written by nobody knows whom: `innerHTML` and the like, and `trustHtml`, given
 * a value that is not a constant of the code nor the result of a sanitizer.
 */
export const noUnsafeHtml = createRule({
  name: 'no-unsafe-html',
  meta: {
    type: 'problem',
    docs: { description: 'Disallow writing HTML that is not constant without sanitizing it' },
    messages: {
      html: 'This text becomes HTML as it is: one written by a user, or read from a server, can run its code in the page. Use a template, the directive @@innerHtml, or sanitizeHtml() of @xaendar/directives.',
      trust: 'trustHtml() leaves the text as it is, whatever it holds: give it only HTML written in the code or already checked. @@innerHtml sanitizes any other by itself.'
    },
    schema: []
  },
  defaultOptions: [],
  create(context) {
    const services: RuleServices = { sourceCode: context.sourceCode, types: getParserServices(context) };
    const constants: Map<TSESTree.Node, boolean> = new Map();

    /**
     * Checks each text a node writes as HTML.
     *
     * @param node - The node.
     */
    const check = (node: TSESTree.AssignmentExpression | TSESTree.CallExpression): void => {
      const trusted = node.type === AST_NODE_TYPES.CallExpression && getXaendarImport(node.callee, services) === 'trustHtml';
      const values = trusted ? node.arguments.slice(0, 1) : getHtmlValues(node, services);
      for (let i = 0; i < values.length; i++) {
        if (!isSafe(values[i], services, constants)) {
          context.report({ node: values[i], messageId: trusted ? 'trust' : 'html' });
        }
      }
    };

    return { AssignmentExpression: check, CallExpression: check };
  }
});

/**
 * Tells whether a text is written in the code, or cleaned by it.
 *
 * @param node - The expression of the text.
 * @param services - The source and the types.
 * @param constants - The constants of the file looked at so far, with the answer of each: every one is followed once,
 *   however many times the texts name it, and also when it names itself.
 * @returns `false` when the text may hold anything.
 */
function isSafe(node: TSESTree.Node, services: RuleServices, constants: Map<TSESTree.Node, boolean>): boolean {
  const value = unwrap(node);
  switch (value.type) {
    case AST_NODE_TYPES.Literal:
      return true;
    case AST_NODE_TYPES.TemplateLiteral:
      return value.expressions.every(part => isSafe(part, services, constants));
    case AST_NODE_TYPES.BinaryExpression:
      return isSafe(value.left, services, constants) && isSafe(value.right, services, constants);
    case AST_NODE_TYPES.LogicalExpression:
      return isSafe(value.left, services, constants) && isSafe(value.right, services, constants);
    case AST_NODE_TYPES.ConditionalExpression:
      return isSafe(value.consequent, services, constants) && isSafe(value.alternate, services, constants);
    case AST_NODE_TYPES.CallExpression:
      if (isSanitizer(services.sourceCode.getText(value.callee))) {
        return true;
      }

      break;
    case AST_NODE_TYPES.Identifier: {
      const definition = findVariable(services.sourceCode.getScope(value), value)?.defs[0]?.node;
      if (definition?.type === AST_NODE_TYPES.VariableDeclarator && definition.parent.kind === 'const' && definition.init && definition.id.type === AST_NODE_TYPES.Identifier) {
        if (!constants.has(definition)) {
          // The answer while the value is looked at: a constant naming itself adds nothing to it
          constants.set(definition, true);
          constants.set(definition, isSafe(definition.init, services, constants));
        }

        if (constants.get(definition)) {
          return true;
        }
      }
    }
  }

  const { program } = services.types;
  return getConstituents(services.types.getTypeAtLocation(value)).every(type => SAFE_TYPES.test(program.getTypeChecker().typeToString(type)));
}

/**
 * Tells whether the name of a function says that it gives clean HTML: `sanitizeHtml`, `DOMPurify.sanitize`, `htmlEscape`.
 *
 * @param callee - The code of what is called.
 * @returns `false` also for the names saying the opposite (`unescapeHtml`), and for the ones cleaning something else.
 */
function isSanitizer(callee: string): boolean {
  const words = CALLED_NAME.exec(callee)![0].split(WORD_END).map(word => word.toLowerCase());
  const index = words.findIndex(word => word.startsWith('sanitize') || word.startsWith('escape'));
  return index !== -1 && !NEGATIONS.has(words[index - 1]) && (words.includes('html') || !words.some(word => OTHER_TEXTS.has(word)));
}
