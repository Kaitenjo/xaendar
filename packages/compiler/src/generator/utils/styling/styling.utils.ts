import { parseStyleDeclarations, splitClasses } from '@xaendar/internals';
import type { Function } from '@xaendar/types';
import type { Expression } from 'typescript';
import { ASTNodeType } from '../../../parser/types/node.enum';
import type { AttributeNode } from '../../../parser/types/nodes/attribute-node.type';
import type { ClassBindingNode } from '../../../parser/types/nodes/class-binding-node.type';
import type { ConditionalBindingNode } from '../../../parser/types/nodes/conditional-binding-node.type';
import type { DirectiveNode } from '../../../parser/types/nodes/directive-node.type';
import type { ElementNode } from '../../../parser/types/nodes/element-node.type';
import type { PartBindingNode } from '../../../parser/types/nodes/part-binding-node.type';
import type { StyleBindingNode } from '../../../parser/types/nodes/style-binding-node.type';
import type { StylingAttributeName } from '../../types/styling-attribute-name.type';
import { toStringLiteral } from '../generator/generator.utils';
import { toArrayLiteral, toRoleName } from '../module-code/module-code.utils';

/**
 * The shift from the flags of the `class`, the `style` and the `part` of an element another source of its template
 * writes (`1`, `2`, `4`) to the flags of the ones its component or its directives may write (`8`, `16`, `32`), in the
 * `styling` of an element (see `RenderElement.styling` of the runtime).
 *
 * N.B. Equal to the one of the runtime (`STYLING_SHIFT` of `styling-binding.util.ts` in `@xaendar/core`), which reads
 * the flags: change both together, as the compiled templates and the runtime are released together.
 */
export const STYLING_SHIFT = 3;

/**
 * The position of each directive among the ones its element applies, in the order they appear, its conditional
 * bindings included, for an element applying more than one (see `RenderElementDirective.order` of the runtime): filled
 * when the element is generated, read when its directives are, in the branches of its conditional bindings too.
 */
const directiveOrders = new WeakMap<DirectiveNode, number>();

/**
 * Gives each directive of an element applying more than one its position among them, in the order they appear, the
 * ones of the branches of its conditional bindings included: of two directives writing the same key of `class` or
 * `style`, the one appearing later wins. Both generators call it before mapping the directives of the element.
 *
 * @param node - The element.
 */
export function orderDirectives(node: ElementNode): void {
  const directives = node.directives.concat(collectBranchDirectives(node.conditionalBindings));
  if (directives.length > 1) {
    directives.sort((first, second) => first.span.start - second.span.start);
    for (let i = 0; i < directives.length; i++) {
      directiveOrders.set(directives[i], i);
    }
  }
}

/**
 * Gives the position of a directive among the ones of its element (see {@link orderDirectives}).
 *
 * @param directive - The directive.
 * @returns The position, `undefined` for the only directive of an element.
 */
export function getDirectiveOrder(directive: DirectiveNode): number | undefined {
  return directiveOrders.get(directive);
}

/**
 * Splits the attributes of an element, or of a branch of one of its conditional bindings, into its `class`, its
 * `style`, its `part` and the other ones: `class`, `style` and `part` are written key by key, merged with the other
 * sources writing them (see `_RenderStyling` of the runtime), unless the component declares an input with their name.
 *
 * @param attributes - The attributes.
 * @param isInput - Tells whether a name is the one of an input of the element.
 * @returns The other attributes, then `class`, `style` and `part`, `undefined` when the element does not write them.
 */
export function splitStylingAttributes(attributes: readonly AttributeNode[], isInput: Function<[name: string], boolean>): [rest: AttributeNode[], classAttribute: AttributeNode | undefined, styleAttribute: AttributeNode | undefined, partAttribute: AttributeNode | undefined] {
  const rest = new Array<AttributeNode>();
  let classAttribute: AttributeNode | undefined;
  let styleAttribute: AttributeNode | undefined;
  let partAttribute: AttributeNode | undefined;
  for (let i = 0; i < attributes.length; i++) {
    const attribute = attributes[i];
    const { name } = attribute;
    if (name === 'class' && !isInput(name)) {
      classAttribute = attribute;
    } else if (name === 'style' && !isInput(name)) {
      styleAttribute = attribute;
    } else if (name === 'part' && !isInput(name)) {
      partAttribute = attribute;
    } else {
      rest.push(attribute);
    }
  }

  return [rest, classAttribute, styleAttribute, partAttribute];
}

/**
 * Writes the text of a static `class` or `part` as both generators do: its names, each once, with one space between them,
 * however the template lays them out. The server and the browser write the same text, so the hydration writes none.
 *
 * @param text - The text the template writes.
 * @returns The text, `undefined` when it holds no name: the attribute is left out.
 */
export function toTokensText(text: string): string | undefined {
  return splitClasses(text)?.join(' ');
}

/**
 * Writes the members of the descriptor of the `class`, of the `style` or of the `part` of an element (see
 * `_RenderStyling` of the runtime), without its setter: its string, static, parsed here (`text`, `statics`), or an
 * expression (`string`, with `parse: _parseStyle`, the parser of the declarations, for `style`), and the keys it binds
 * one by one (`keys`, `values`, `units`), with what writes the properties of `style` (`properties: _STYLE_PROPERTIES`).
 * The expressions are functions of the module, named after the attribute (`div0$class`, `div0$class_active`, `div0$style_width`), which `declare`
 * writes.
 *
 * @param attribute - The attribute.
 * @param string - The attribute holding the string, if any.
 * @param keys - The keys bound one by one: `class.name`, `style.name` or `part.name`.
 * @param declare - Declares the function computing an expression, given the role it is named after, returning its name.
 * @returns The members, `undefined` when the element writes nothing on the attribute.
 */
export function describeStyling(attribute: StylingAttributeName, string: AttributeNode | undefined, keys: ReadonlyArray<ClassBindingNode | StyleBindingNode | PartBindingNode>, declare: Function<[role: string, expression: Expression], string>): string[] | undefined {
  const members = [`name: '${attribute}'`];
  if (string) {
    const { value } = string;
    if (typeof value !== 'string') {
      members.push(`string: ${declare(attribute, value.expression)}`);
      // The parser of the declarations comes with the templates binding a style string alone
      if (attribute === 'style') {
        members.push('parse: _parseStyle');
      }
    } else {
      const statics = attribute === 'style' ? toStyleStatics(value) : toClassStatics(value);
      if (statics) {
        members.push(`text: ${toStringLiteral(attribute === 'style' ? value : toTokensText(value)!)}`, `statics: ${statics}`);
      }
    }
  }

  if (keys.length) {
    const names = keys.map(keyName);
    members.push(`keys: ${toArrayLiteral(names.map(toStringLiteral))}`, `values: ${toArrayLiteral(keys.map((key, i) => declare(`${attribute}_${toRoleName(names[i])}`, key.value.expression)))}`);
    if (keys.some(key => key.type === ASTNodeType.StyleBinding && key.unit)) {
      members.push(`units: ${toArrayLiteral(keys.map(key => toStringLiteral((key as StyleBindingNode).unit ?? '')))}`);
    }
  }

  if (members.length === 1) {
    return undefined;
  }

  // What writes the properties comes with the templates writing a style alone
  if (attribute === 'style') {
    members.push('properties: _STYLE_PROPERTIES');
  }

  return members;
}

/**
 * Gives the key a binding writes: the class, the style property or the part.
 *
 * @param key - The binding.
 * @returns The key.
 */
function keyName(key: ClassBindingNode | StyleBindingNode | PartBindingNode): string {
  switch (key.type) {
    case ASTNodeType.ClassBinding:
      return key.className;

    case ASTNodeType.PartBinding:
      return key.partName;

    default:
      return key.property;
  }
}

/**
 * Writes the opinions of a static `class` or `part` string as the runtime reads them: each class or part, present.
 *
 * @param text - The string.
 * @returns The code of the array, `undefined` when the string holds no token.
 */
function toClassStatics(text: string): string | undefined {
  const classes = splitClasses(text);
  return classes && toArrayLiteral(classes.flatMap(name => [toStringLiteral(name), 'true']));
}

/**
 * Writes the opinions of a static `style` string as the runtime reads them: the names and the values of its
 * declarations, parsed as the runtime parses a string it computes.
 *
 * @param text - The string.
 * @returns The code of the array, `undefined` when the string holds no declaration.
 */
function toStyleStatics(text: string): string | undefined {
  const declarations = parseStyleDeclarations(text);
  return declarations && toArrayLiteral(declarations.map(toStringLiteral));
}

/**
 * Collects the directives the branches of conditional bindings apply, nested ones included.
 *
 * @param conditionalBindings - The conditional bindings.
 * @returns The directives.
 */
function collectBranchDirectives(conditionalBindings: readonly ConditionalBindingNode[]): DirectiveNode[] {
  let directives = new Array<DirectiveNode>();
  for (let i = 0; i < conditionalBindings.length; i++) {
    const { branches } = conditionalBindings[i];
    for (let j = 0; j < branches.length; j++) {
      directives = directives.concat(branches[j].directives, collectBranchDirectives(branches[j].conditionalBindings));
    }
  }

  return directives;
}
