import { LATE_ATTRIBUTES } from '../../../costants/late-attributes.constant';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { AttributeNode } from '../../../parser/types/nodes/attribute-node.type';
import type { ConditionalBindingBranchNode } from '../../../parser/types/nodes/conditional-binding-branch-node.type';
import type { ConditionalBindingNode } from '../../../parser/types/nodes/conditional-binding-node.type';

/**
 * Puts the attributes of an element that have to be written after others of it (see `LATE_ATTRIBUTES`) after all of them:
 * the runtime writes them one at a time, in this order, where the HTML parser gives them to the element together.
 *
 * @param tagName - The tag name of the element.
 * @param attributes - The attributes, of the element or of a branch of one of its conditional bindings.
 * @returns The attributes in the order they are to be written, and the ones among them waiting for a bound one: a static
 *   one is then to be written as the bindings are, since the static attributes are all written before them.
 */
export function orderLateAttributes(tagName: string, attributes: AttributeNode[]): [ordered: AttributeNode[], afterBindings: ReadonlySet<AttributeNode>] {
  const afterBindings = new Set<AttributeNode>();
  const late = new Array<AttributeNode>();
  for (const [name, awaited] of LATE_ATTRIBUTES.get(tagName) ?? []) {
    const attribute = attributes.find(candidate => nameOf(candidate) === name);
    const before = attributes.filter(candidate => awaited.has(nameOf(candidate)));
    if (attribute && before.length) {
      late.push(attribute);
      if (before.some(({ value }) => typeof value !== 'string')) {
        afterBindings.add(attribute);
      }
    }
  }

  return [late.length ? attributes.filter(attribute => !late.includes(attribute)).concat(late) : attributes, afterBindings];
}

/**
 * Puts the attributes that have to be written after the ones a conditional binding writes (see `LATE_ATTRIBUTES`) after
 * it: the runtime applies the conditional bindings, in the order they are declared, after the attributes.
 *
 * An attribute of the element, as the `value` of `<input type="range" value="150" @if (large()) { max="200" }>`, goes into
 * a conditional binding of its own, the last one, whose only branch is always selected. A conditional binding writing one
 * goes after the others: moved whole, which changes nothing else, since no two of them write the same attribute, class or
 * property.
 *
 * @param tagName - The tag name of the element.
 * @param bindings - What the element, or a branch of one of its conditional bindings, declares.
 * @returns The attributes and the conditional bindings to generate in place of the ones declared.
 */
export function deferLateAttributes<Bindings extends Pick<ConditionalBindingBranchNode, 'attributes' | 'conditionalBindings'>>(tagName: string, bindings: Bindings): Bindings {
  let { attributes, conditionalBindings } = bindings;
  for (const [name, awaited] of LATE_ATTRIBUTES.get(tagName) ?? []) {
    const last = conditionalBindings.findLastIndex(conditionalBinding => writesAny(conditionalBinding, awaited));
    if (last < 0) {
      continue;
    }

    const names = new Set([name]);
    const late = conditionalBindings.filter((conditionalBinding, i) => i < last && writesAny(conditionalBinding, names));
    const attribute = attributes.find(candidate => nameOf(candidate) === name);
    if (attribute) {
      attributes = attributes.filter(candidate => candidate !== attribute);
      late.push(selectAlways(attribute));
    }

    conditionalBindings = conditionalBindings.filter(conditionalBinding => !late.includes(conditionalBinding)).concat(late);
  }

  return { ...bindings, attributes, conditionalBindings };
}

/**
 * Takes from the attributes of the `<img>` of a `<picture>` the ones to write once it is inserted: its `src` and its
 * `srcset`, which WebKit asks for as soon as they are written, then asks for the image of the `<source>` it chooses once
 * the image is in the `<picture>`.
 *
 * @param attributes - The attributes of the image.
 * @returns The attributes to write before the image is inserted, and the ones to write after, in the order declared.
 */
export function splitPictureAttributes(attributes: readonly AttributeNode[]): [before: AttributeNode[], after: AttributeNode[]] {
  const isLate = (attribute: AttributeNode): boolean => nameOf(attribute) === 'src' || nameOf(attribute) === 'srcset';
  return [attributes.filter(attribute => !isLate(attribute)), attributes.filter(isLate)];
}

/**
 * Creates a conditional binding writing an attribute whatever the state of the application is.
 *
 * @param attribute - The attribute.
 * @returns The conditional binding.
 */
function selectAlways(attribute: AttributeNode): ConditionalBindingNode {
  const { span } = attribute;
  const branch: ConditionalBindingBranchNode<never> = {
    type: ASTNodeType.ConditionalBindingBranch,
    condition: null,
    conditionSpans: [],
    attributes: [attribute],
    classBindings: [],
    styleBindings: [],
    partBindings: [],
    events: [],
    conditionalBindings: [],
    directives: [],
    structuralDirectives: [],
    span
  };
  return { type: ASTNodeType.IfBinding, branches: [branch], span };
}

/**
 * Tells whether a branch of a conditional binding, or of one nested in it, writes one of some attributes.
 *
 * @param conditionalBinding - The conditional binding.
 * @param names - The names of the attributes, in lower case.
 * @returns `true` if one of its branches writes one, `false` otherwise.
 */
function writesAny({ branches }: ConditionalBindingNode, names: ReadonlySet<string>): boolean {
  return branches.some(({ attributes, conditionalBindings }) => attributes.some(attribute => names.has(nameOf(attribute))) || conditionalBindings.some(nested => writesAny(nested, names)));
}

/**
 * Gives the name of the attribute of the element an attribute of a template writes, as HTML compares it.
 *
 * @param attribute - The attribute.
 * @returns The name in lower case, without the `attr.` it may be written with.
 */
function nameOf({ name, attribute }: AttributeNode): string {
  return (attribute ?? name).toLowerCase();
}
