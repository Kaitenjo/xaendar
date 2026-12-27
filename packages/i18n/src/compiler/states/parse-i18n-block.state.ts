import {
  ASTNodeType,
  findContentEnd,
  findContentStart,
  parseExtensionBlock,
  type ASTNode,
  type ExtensionBranchNode,
  type ExtensionNode,
  type ExtensionParserFunction
} from '@xaendar/compiler/extension';
import { PLURAL_BLOCK } from '../constants/plural-block.constant';
import { SELECT_BLOCK } from '../constants/select-block.constant';
import { readNumberLiteral, readStringLiteral } from '../utils/i18n-block/i18n-block.utils';
import { parseI18nValue } from '../utils/i18n-marker/i18n-marker.utils';
import { assertMessageNodes } from '../utils/message-content/message-content.utils';

/**
 * The characters of the key of a `@case` of a `@select`: it is written in the message of the catalogs, `{gender, select,
 * female {…}}`, where it ends at the first space or brace.
 */
const SELECT_KEY = /^[A-Za-z0-9_-]+$/;

/**
 * Parses a `@plural` or a `@select` (the `parser` function of both): the generic parser reads the block (the first
 * parameter an expression, the branches between its braces), which this function validates and prepares. The second
 * parameter, if any, is the i18n value of the message the block is, and is kept in `ExtensionNode.data` (`I18nBlockData`).
 * The content of each branch is a message: its first and its last text are trimmed of ASCII whitespace, so that what is
 * rendered is what the catalogs hold, and it holds only text, interpolations and unmarked elements.
 *
 * @example
 * // @plural (count()) { @case (0) { None } @one { One } @other { { count() } } }
 * // @select (kind, 'meaning|description@@id') { @case ('a') { A } @other { Other } }
 *
 * @param cursor - The parser cursor positioned on the keyword.
 * @param parseNode - Parses the next node.
 * @param token - The keyword.
 * @returns The node.
 * @throws If the block takes more than two parameters or the second is not a text, a `@case` is not valid for the block
 *   or is written twice, the i18n value is not valid, or a branch holds anything but a message.
 */
export const parseI18nBlock: ExtensionParserFunction = (cursor, parseNode, token) => {
  const plural = token.kind === 'plural';
  const node = parseExtensionBlock(cursor, parseNode, token, plural ? PLURAL_BLOCK : SELECT_BLOCK);
  const name = `@${node.kind}`;
  const example = plural ? '@plural (count, \'cart items|shown in the header@@cart.header\') { … }' : '@select (gender, \'user profile|shown in the header@@profile.gender\') { … }';
  if (node.parameters.length > 2) {
    throw new Error(`${name} takes the value it selects on and, optionally, the i18n value of its message: write ${example}`, { cause: node.parameters[2].span });
  }

  const [, second] = node.parameters;
  if (second) {
    const value = readStringLiteral(second);
    if (value === undefined) {
      throw new Error(`The second parameter of a ${name} is the i18n value of its message, a text between quotes: write ${example}`, { cause: second.span });
    }

    node.data.marker = parseI18nValue(value, second.span);
  }

  const owner = {
    name: `a ${name}`,
    place: `a branch of a ${name}`,
    advice: `Write it around the ${name} instead, e.g. @if (visible()) { ${name} (count()) { … } }`
  };
  const keys = new Set<string | number>();
  for (let i = 0; i < node.branches.length; i++) {
    const branch = node.branches[i];
    if (branch.kind === 'case') {
      assertCase(node, branch, keys);
    }

    branch.children = trimMessage(branch.children);
    assertMessageNodes(owner, branch.children);
  }

  return node;
};

/**
 * Ensures a `@case` of a `@plural` is written with one number, or one of a `@select` with one key, and that no other
 * `@case` of the block selects the same value.
 *
 * @param node - The node of the block.
 * @param branch - The `@case`.
 * @param written - The values of the `@case`s read before it, which it adds its own to.
 * @throws If the `@case` has not exactly one parameter, of the kind the block takes, or its value is written twice.
 */
function assertCase(node: ExtensionNode, branch: ExtensionBranchNode, written: Set<string | number>): void {
  const plural = node.kind === 'plural';
  const [first, ...rest] = branch.parameters;
  const example = plural ? '@case (0) { … }' : '@case (\'female\') { … }';
  if (rest.length) {
    throw new Error(`A @case of a @${node.kind} takes one value: write ${example}, one @case for each value`, { cause: rest[0].span });
  }

  const value = plural ? readNumberLiteral(first) : readStringLiteral(first);
  if (value === undefined) {
    throw new Error(plural
      ? `A @case of a @plural takes a number written as it is, an integer or a decimal: write ${example}. To select on a text, write a @select`
      : `A @case of a @select takes a key written as a text between quotes: write ${example}. To select on a number, write a @plural`, { cause: first.span });
  }

  if (!plural && !SELECT_KEY.test(value as string)) {
    throw new Error(`"${value}" is not a valid key of a @select: the message of the catalogs writes it as it is, so write letters, digits, _ and - only, e.g. ${example}`, { cause: first.span });
  }

  if (written.has(value)) {
    throw new Error(`@case (${first.text}) is written twice in this @${node.kind}: write it once, as the first one is the one that is rendered`, { cause: first.span });
  }

  written.add(value);
}

/**
 * Trims the whitespace laying out the content of a branch: the one starting its first text and the one ending its last, so
 * that the branch renders the text its message holds. A text left empty, as the one before the first element of a branch
 * inside a `<pre>`, is no node of it.
 *
 * @param nodes - The nodes of the branch.
 * @returns The nodes, trimmed.
 */
function trimMessage(nodes: readonly ASTNode[]): ASTNode[] {
  const trimmed = nodes.slice();
  const first = trimmed[0];
  if (first?.type === ASTNodeType.Text) {
    trimmed[0] = { ...first, value: first.value.slice(findContentStart(first.value)) };
  }

  const last = trimmed[trimmed.length - 1];
  if (last?.type === ASTNodeType.Text) {
    trimmed[trimmed.length - 1] = { ...last, value: last.value.slice(0, findContentEnd(last.value)) };
  }

  return trimmed.filter(node => node.type !== ASTNodeType.Text || node.value);
}
