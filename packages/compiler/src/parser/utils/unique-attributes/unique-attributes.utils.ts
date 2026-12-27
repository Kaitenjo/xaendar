import type { Function, VoidFunction } from '@xaendar/types';
import { DeclaredNames } from '../../models/declared-names/declared-names.model';
import type { AttributeNode } from '../../types/nodes/attribute-node.type';
import type { ConditionalBindingBranchNode } from '../../types/nodes/conditional-binding-branch-node.type';
import type { ConditionalBindingNode } from '../../types/nodes/conditional-binding-node.type';

/**
 * Ensures every attribute/property is bound at most once at a time on an element or on a directive,
 * across the element (or the directive) itself and all of its (nested) conditional bindings.
 *
 * A conditional binding cannot share an attribute with its owner or with
 * another conditional binding: when its selected branch changes the runtime
 * unbinds the attribute (removing it or restoring the property's default),
 * which would clobber the value set by the other binding.
 * The branches of a conditional binding can instead bind the same attribute,
 * since only one of them is applied at a time.
 * Events are not checked, since an element may listen to the same event more than once.
 *
 * Two attributes count as the same one when they have the same key: the parser tells apart `title` and `attr.title` on a
 * custom element, whose `title` may be an input, while the type-check, knowing the inputs, counts them as one when
 * `title` is not an input.
 *
 * @param attributes - Attribute nodes to check.
 * @param conditionalBindings - Conditional bindings whose attributes are checked recursively.
 * @param keyOf - Gives what an attribute binds: two attributes with the same key are the same one.
 * @param describeDuplicate - Builds the error message for an attribute bound more than once, given its key, the
 *   attribute binding it again and the one binding it before.
 * @param bound - Keys of the attributes already bound on the owner.
 * @param visited - The attribute last visited with each key, the branches included: the one an attribute bound again
 *   binds the same as, since an attribute with its key visited after the one it conflicts with either was bound again
 *   itself, which throws first, or applies with it too.
 * @throws If an attribute is bound more than once.
 */
export function assertUniqueAttributes(attributes: AttributeNode[], conditionalBindings: ConditionalBindingNode[], keyOf: Function<[attribute: AttributeNode], string>, describeDuplicate: Function<[key: string, attribute: AttributeNode, previous: AttributeNode], string>, bound = new DeclaredNames(), visited = new Map<string, AttributeNode>()): void {
  for (let i = 0; i < attributes.length; i++) {
    const attribute = attributes[i];
    const key = keyOf(attribute);
    if (bound.has(key)) {
      throw new Error(describeDuplicate(key, attribute, visited.get(key)!), { cause: attribute.span });
    }

    bound.add(key);
    visited.set(key, attribute);
  }

  assertUniqueInBranches(conditionalBindings, bound, branch => assertUniqueAttributes(branch.attributes, branch.conditionalBindings, keyOf, describeDuplicate, bound, visited));
}

/**
 * Returns the name the parser of the browser gives to an attribute written with a name, as `setAttribute` does on an
 * HTML element: its ASCII letters in lower case, any other letter as written, so that `data-É` and `data-é`, or `K`
 * (the Kelvin sign) and `k`, are two attributes, which `toLowerCase` would make one.
 *
 * @param name - The name of the attribute, as written.
 * @returns The name of the attribute.
 */
export function readAttributeName(name: string): string {
  return name.replace(/[A-Z]+/g, letters => letters.toLowerCase());
}

/**
 * Runs a uniqueness check on every branch of a list of conditional bindings.
 *
 * The branches of a conditional binding are mutually exclusive, so they can declare the same names: the ones a branch
 * declares are taken back once it is checked. Only once all the branches of a conditional binding have been checked the
 * names they declare are declared again, so that the following conditional bindings cannot declare them.
 *
 * @param conditionalBindings - The conditional bindings whose branches are checked.
 * @param declared - The names declared so far, updated with the ones declared by the branches.
 * @param assertUnique - Checks a branch against the names declared, declaring the ones of the branch.
 */
export function assertUniqueInBranches(conditionalBindings: ConditionalBindingNode[], declared: DeclaredNames, assertUnique: VoidFunction<[branch: ConditionalBindingBranchNode]>): void {
  for (let i = 0; i < conditionalBindings.length; i++) {
    const { branches } = conditionalBindings[i];
    const { size } = declared;
    const declaredInBranches = new Array<string[]>();
    for (let j = 0; j < branches.length; j++) {
      assertUnique(branches[j]);
      declaredInBranches.push(declared.takeBack(size));
    }

    for (let j = 0; j < declaredInBranches.length; j++) {
      const names = declaredInBranches[j];
      for (let k = 0; k < names.length; k++) {
        declared.add(names[k]);
      }
    }
  }
}
