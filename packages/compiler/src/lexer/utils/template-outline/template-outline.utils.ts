import { isVoidElement } from '@xaendar/internals';
import type { ExtensionRegistry } from '../../../extension/registry/extension-registry.model';
import type { ExtensionBranch } from '../../../extension/types/extension-branch.type';
import type { ElementNamespace } from '../../../types/element-namespace.type';
import type { Span } from '../../../types/span.type';
import { getChildrenNamespace, getElementNamespace } from '../../../utils/element-namespace/element-namespace.utils';
import type { TemplateOutline } from '../../types/template-outline.type';
import { TokenType } from '../../types/token-type.enum';
import type { Token } from '../../types/token.type';
import { closesTag, OpenTagNames } from '../open-tag-names/open-tag-names.model';

/**
 * An element, a block or the bindings of a directive not closed yet.
 */
type OpenConstruct = {
  /**
   * What closes it where the template ends.
   */
  closer: string;
  /**
   * The tag name of an element, `undefined` for a block and for the bindings of a directive.
   */
  readonly tagName?: string;
  /**
   * The span of what opens it: the whole opening tag of an element.
   */
  readonly span: Span;
  /**
   * The namespace of what is written in it.
   */
  readonly namespace: ElementNamespace;
  /**
   * The names of the elements open in the same block, along with an element itself, or in the block it is.
   */
  readonly names: OpenTagNames;
  /**
   * The branches the braces of a block still need before they close (see {@link describeBlock}).
   */
  missing?: readonly ExtensionBranch[];
  /**
   * Whether the tags of an element say something of what the template declares there, and stay once it closes: it
   * declares an element ref or a template, a structural directive makes a scope of its content, or its content is of
   * another namespace, as the one of an `<svg>` is.
   */
  isKept?: boolean;
};

/**
 * Leaves in a template, read up to an expression being written, what the expression can read: the `@import`s, the
 * `@let`s, the element refs and the templates declared before it, the elements giving them their scope or their
 * namespace (`*directive()`, `<svg>`), the blocks, the elements still open around it. The rest becomes spaces, so that no
 * offset moves, along with what is wrong in it: the other elements (an `<img>` without its `/>`, one left open in an
 * element or in a block that closes), the end tags closing nothing, the interpolations of the text (`{ total( }`) and the
 * calls of the templates.
 *
 * @example
 * outlineTemplate('<p><img src="a">{ a( }<b title="', tokens); // { text: '<p>                   <b title="', closer: ' /></p>' }
 *
 * @param text - The template up to the expression.
 * @param tokens - The tokens of the text.
 * @param registry - The extensions, whose blocks the text may hold.
 * @returns The text left, and what closes what is open at its end.
 */
export function outlineTemplate(text: string, tokens: readonly Token[], registry?: ExtensionRegistry): TemplateOutline {
  const open = new Array<OpenConstruct>();
  const blanks = new Array<Span>();
  const outermostNames = new OpenTagNames();
  let lastTag: OpenConstruct | undefined;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const { namespace, names } = open.at(-1) ?? { namespace: 'html', names: outermostNames };

    switch (token.type) {
      case TokenType.TAG_OPEN_NAME: {
        const tagName = token.parts[0];
        const content = getChildrenNamespace(tagName, getElementNamespace(tagName, namespace));
        // The tag closes itself as long as its bindings are being written
        lastTag = { closer: ' />', tagName, span: { ...token.span }, namespace: content, names, isKept: content !== namespace };
        open.push(lastTag);
        names.open(tagName);
        break;
      }

      case TokenType.ELEMENT_REF:
      case TokenType.TEMPLATE_DECLARATION:
        open[open.length - 1].isKept = true;
        break;

      case TokenType.TAG_OPEN_END: {
        const element = open[open.length - 1];
        element.closer = `</${element.tagName}>`;
        element.span.end = token.span.end;
        // A void element holds nothing: what follows it is beside it
        if (isVoidElement(element.tagName!)) {
          closeConstruct(open, open.length - 1, blanks);
          blanks.push(element.span);
        }
        break;
      }

      case TokenType.TAG_SELF_CLOSE:
        open[open.length - 1].span.end = token.span.start;
        closeElement(open, open.length - 1, token.span, blanks);
        break;

      case TokenType.TAG_CLOSE_NAME:
        closeElement(open, findClosedElement(open, names, token.parts[0]), token.span, blanks);
        break;

      case TokenType.BLOCK_OPEN:
        // The condition, if any, is between the keyword and the brace
        open.push({ ...describeBlock(tokens[tokens[i - 1].type === TokenType.CONDITION ? i - 2 : i - 1], registry), span: token.span, namespace, names: new OpenTagNames() });
        break;

      case TokenType.EXTENSION: {
        // A branch written is not missing any more
        const holder = open.at(-1);
        if (holder?.missing) {
          holder.missing = holder.missing.filter(({ keyword, kind = keyword }) => kind !== token.kind);
        }
        break;
      }

      case TokenType.STRUCTURAL_DIRECTIVE:
        // It may be bound in a block of the opening tag, which is the innermost construct then
        lastTag!.isKept = true;
        open.push({ closer: ')', span: token.span, namespace, names: new OpenTagNames() });
        break;

      case TokenType.DIRECTIVE:
        open.push({ closer: ')', span: token.span, namespace, names: new OpenTagNames() });
        break;

      case TokenType.BLOCK_CLOSE:
      case TokenType.DIRECTIVE_CLOSE:
        closeConstruct(open, open.findLastIndex(({ tagName }) => tagName === undefined), blanks);
        break;

      // The token starts after the `{`, which the expression may start with too, and leaves out the cast, a token of its own; the value of an attribute goes with its tag
      case TokenType.INTERPOLATION_EXPRESSION: {
        const next = tokens[i + 1];
        if (tokens[i - 1]?.type !== TokenType.ATTRIBUTE) {
          blanks.push({ start: text.lastIndexOf('{', token.span.start - 1), end: (next?.type === TokenType.CAST ? next : token).span.end });
        }
        break;
      }

      // The keyword is a token of its own
      case TokenType.RENDER_CALL:
        blanks.push({ start: text.lastIndexOf('@', token.span.start), end: token.span.end });
        break;
    }
  }

  return { text: blankOut(text, blanks), closer: open.reverse().map(({ closer, missing }) => `${writeBranches(missing)}${closer}`).join('') };
}

/**
 * Writes the block of a keyword with nothing in it but the branches it needs, e.g. ` {}`, or ` { @other {}}` for the
 * `@plural` of `@xaendar/i18n`.
 *
 * @param keyword - The token of the keyword.
 * @param registry - The extensions, one of which may declare the block.
 * @returns The block, after a space.
 */
export function writeEmptyBlock(keyword: Token, registry?: ExtensionRegistry): string {
  const { closer, missing } = describeBlock(keyword, registry);
  return ` {${writeBranches(missing)}${closer}`;
}

/**
 * Tells what a block needs to be read once its content ends: a `@try` its `@catch`, a block of an extension the branches
 * it requires, between its braces or after them (see `ExtensionBlock.body`).
 *
 * @param keyword - The token of the keyword of the block.
 * @param registry - The extensions, one of which may declare the block.
 * @returns What closes the block, with what follows it, and the branches its braces need.
 */
function describeBlock(keyword: Token, registry?: ExtensionRegistry): Pick<OpenConstruct, 'closer' | 'missing'> {
  if (keyword.type === TokenType.TRY) {
    return { closer: '} @catch {}' };
  }

  const block = keyword.type === TokenType.EXTENSION ? registry?.getBlock(keyword.extension, keyword.kind) : undefined;
  const required = block?.branches?.filter(branch => branch.required);
  return block?.body === 'branches' ? { closer: '}', missing: required } : { closer: `}${writeBranches(required)}` };
}

/**
 * Writes some branches of a block, with nothing in them.
 *
 * @param branches - The branches.
 * @returns The branches, each one after a space.
 */
function writeBranches(branches: readonly ExtensionBranch[] = []): string {
  return branches.map(({ keyword }) => ` @${keyword} {}`).join('');
}

/**
 * Finds the element an end tag closes: the innermost one of its name opened in the same block.
 *
 * @param open - What is open, the innermost last.
 * @param names - The names of the elements open in the block.
 * @param name - The name of the end tag.
 * @returns The index of the element, `-1` when the end tag closes none.
 */
function findClosedElement(open: readonly OpenConstruct[], names: OpenTagNames, name: string): number {
  return names.has(name) ? open.findLastIndex(({ tagName }) => tagName !== undefined && closesTag(name, tagName)) : -1;
}

/**
 * Closes an element with its `/>` or its end tag: its tags are blanked out unless they are kept (see `isKept`), and so
 * is an end tag closing nothing.
 *
 * @param open - What is open, the innermost last, emptied in place from the element on.
 * @param index - The index of the element, `-1` for none.
 * @param end - The span of the `/>` or of the end tag.
 * @param blanks - The spans to blank out, filled.
 */
function closeElement(open: OpenConstruct[], index: number, end: Span, blanks: Span[]): void {
  if (index === -1) {
    blanks.push(end);
    return;
  }

  const { isKept, span } = open[index];
  closeConstruct(open, index, blanks);
  if (!isKept) {
    blanks.push(span, end);
  }
}

/**
 * Closes an element, a block or the bindings of a directive, along with the elements left open in it, whose tags nothing
 * closes.
 *
 * @param open - What is open, the innermost last, emptied in place from the one closed on.
 * @param index - The index of the one closed.
 * @param blanks - The spans to blank out, filled.
 */
function closeConstruct(open: OpenConstruct[], index: number, blanks: Span[]): void {
  for (let i = index; i < open.length; i++) {
    const { tagName, names, span } = open[i];
    if (tagName !== undefined) {
      names.close(tagName);
    }

    if (i > index) {
      blanks.push(span);
    }
  }

  open.length = index;
}

/**
 * Writes spaces over some spans of a text.
 *
 * @param text - The text.
 * @param spans - The spans, one apart from the other, sorted in place.
 * @returns The text, as long as before.
 */
function blankOut(text: string, spans: Span[]): string {
  let blanked = '';
  let position = 0;
  spans.sort((first, second) => first.start - second.start);
  for (let i = 0; i < spans.length; i++) {
    const { start, end } = spans[i];
    blanked = `${blanked}${text.slice(position, start)}${' '.repeat(end - start)}`;
    position = end;
  }

  return `${blanked}${text.slice(position)}`;
}
