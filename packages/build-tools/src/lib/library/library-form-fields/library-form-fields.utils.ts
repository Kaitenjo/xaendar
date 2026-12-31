import { getWebComponentDeclarations, type LibraryComponentMetadata, readHostDirectives, readLibraryClass } from '@xaendar/compiler';
import { type ClassLikeDeclaration, type Expression, isClassLike, isPropertyDeclaration, isSetAccessorDeclaration, type Program, type Symbol, SyntaxKind, type Type, type TypeChecker, TypeFlags } from 'typescript';
import type { FormAttribute } from '../../types/form-attribute.type';
import type { FormField } from '../../types/form-field.type';
import type { InputTypes } from '../../types/input-types.type';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryElement } from '../../types/library-element.type';
import { findAccessor, findValueType, toElementSource } from '../library-custom-elements/library-custom-elements.utils';

/**
 * The callbacks the browser calls on a form-associated element: a host directive declaring one makes its component
 * such an element, as `@WebComponent` does when it defines the class.
 */
const FORM_CALLBACKS: readonly string[] = ['formAssociatedCallback', 'formDisabledCallback', 'formResetCallback', 'formStateRestoreCallback'];

/**
 * The attributes a field of a form is disabled, named and given to a form by.
 */
const FORM_ATTRIBUTES: readonly FormAttribute[] = ['disabled', 'name', 'form'];

/**
 * The inputs holding the value of an element for a form of a framework, when they are models: the first one it has.
 */
export const FORM_MODELS: readonly string[] = ['value', 'checked'];

/**
 * The types that take the `null` a form writes to clear a field, alone or in a union.
 */
const NULL_TYPES = TypeFlags.Null | TypeFlags.Any | TypeFlags.Unknown;

/**
 * Finds the elements of a library the browser takes for fields of a form, which it disables, names and gives to a form
 * by their attributes `disabled`, `name` and `form`: the ones whose class, or an ancestor, declares a static
 * `formAssociated` or a host directive with a callback of the forms (`FormAssociatedDirective` of `@xaendar/forms`).
 * The declarations of an ancestor of another library hold no decorator: its manifest tells it.
 *
 * @param analysis - What the build reads of the sources of the library.
 * @param elements - The elements of the library.
 * @param program - The program of the library.
 * @returns What their types and wrappers are written from, by tag.
 */
export function collectFormFields(analysis: LibraryAnalysis, elements: readonly LibraryElement[], program: Program): ReadonlyMap<string, FormField> {
  const checker = program.getTypeChecker();
  const fields = new Map<string, FormField>();
  for (let i = 0; i < elements.length; i++) {
    const { selector, module, className } = elements[i];
    const { klass, symbol, type } = toElementSource(analysis.entries[module], className, analysis.base, program);
    if (isFormAssociated(symbol, klass, checker) || hasFormDirective(klass, checker)) {
      // The element holds an input of a host directive under the name it is exposed with
      const inputs = new Set(Array.from(analysis.declarations.get(`${module}#${className}`)!.properties, ([key, { name, exposed }]) => exposed ? key : name));
      const attributes = FORM_ATTRIBUTES.filter(attribute => !inputs.has(attribute));
      fields.set(selector, { attributes, members: attributes.filter(attribute => hasMember(type, attribute)) });
    }
  }

  return fields;
}

/**
 * Reads what the types of the inputs of the elements accept, which the wrappers of a framework are written from. The types
 * tell, not their text in the Custom Elements Manifest, where the name of an alias may hide a `null` or a `boolean`.
 *
 * @param analysis - What the build reads of the sources of the library.
 * @param elements - The elements of the library.
 * @param program - The program of the library.
 * @returns The inputs accepting each value.
 */
export function collectInputTypes(analysis: LibraryAnalysis, elements: readonly LibraryElement[], program: Program): InputTypes {
  const checker = program.getTypeChecker();
  const booleans = new Set<string>();
  const nulls = new Set<string>();
  for (let i = 0; i < elements.length; i++) {
    const { selector, module, className } = elements[i];
    const source = toElementSource(analysis.entries[module], className, analysis.base, program);
    for (const [key, input] of analysis.declarations.get(`${module}#${className}`)!.properties) {
      const accessor = findAccessor(input.name, input, source);
      const type = accessor && findValueType(checker.getTypeOfSymbol(accessor), checker, 'InputSignal', 'ModelSignal');
      if (!type) {
        continue;
      }

      // The element holds an input of a host directive under the name it is exposed with
      const name = `${selector}.${input.exposed ? key : input.name}`;
      if ((type.isUnion() ? type.types : [type]).some(({ flags }) => flags & NULL_TYPES)) {
        nulls.add(name);
      }

      if (checker.isTypeAssignableTo(checker.getTrueType(), type) && !checker.isTypeAssignableTo(checker.getStringLiteralType(''), type)) {
        booleans.add(name);
      }
    }
  }

  return { booleans, nulls };
}

/**
 * Tells whether a class has a member named like an attribute, a private or an inherited one too, that a framework
 * assigning the attribute to the element would write over. A setter is none: it is written to take the value, as the one
 * of a native field, which writes the attribute.
 *
 * @param type - The type of the class.
 * @param attribute - The attribute.
 * @returns `true` when it has one.
 */
function hasMember(type: Type, attribute: FormAttribute): boolean {
  const declarations = type.getProperty(attribute)?.declarations;
  return !!declarations && !declarations.some(isSetAccessorDeclaration);
}

/**
 * Tells whether a class has a static `formAssociated`, its own or inherited, that is not `false`.
 *
 * @param symbol - The symbol of the class.
 * @param klass - The class.
 * @param checker - The checker of the program.
 * @returns `true` when it has one.
 */
function isFormAssociated(symbol: Symbol, klass: ClassLikeDeclaration, checker: TypeChecker): boolean {
  const field = checker.getTypeOfSymbolAtLocation(symbol, klass).getProperty('formAssociated')?.valueDeclaration;
  return !!field && !(isPropertyDeclaration(field) && field.initializer?.kind === SyntaxKind.FalseKeyword);
}

/**
 * Tells whether a component, or an ancestor, declares a host directive with a callback of the forms, or is one the manifest
 * of another library tells to be a field of a form.
 *
 * @param klass - The class of the component.
 * @param checker - The checker of the program.
 * @returns `true` when one does.
 */
function hasFormDirective(klass: ClassLikeDeclaration, checker: TypeChecker): boolean {
  let current: ClassLikeDeclaration | undefined = klass;
  while (current) {
    const component = getWebComponentDeclarations(current.getSourceFile()).find(declaration => declaration.klass === current);
    if (component && readHostDirectives(component.decorator)?.some(({ directive }) => hasFormCallback(directive, checker))) {
      return true;
    }

    if (current.name && (readLibraryClass(current.getSourceFile().fileName, current.name.text) as LibraryComponentMetadata | undefined)?.formAssociated) {
      return true;
    }

    current = findParent(current, checker);
  }

  return false;
}

/**
 * Finds the class another one extends.
 *
 * @param klass - The class.
 * @param checker - The checker of the program.
 * @returns The declaration of its parent, `undefined` when it has none or a mixin creates it.
 */
function findParent(klass: ClassLikeDeclaration, checker: TypeChecker): ClassLikeDeclaration | undefined {
  const parent = klass.heritageClauses?.find(({ token }) => token === SyntaxKind.ExtendsKeyword)?.types[0].expression;
  const declaration = parent && checker.getTypeAtLocation(parent).symbol?.valueDeclaration;
  return declaration && isClassLike(declaration) ? declaration : undefined;
}

/**
 * Tells whether a host directive declares a callback of the forms.
 *
 * @param directive - The expression naming its class.
 * @param checker - The checker of the program.
 * @returns `true` when it declares one.
 */
function hasFormCallback(directive: Expression, checker: TypeChecker): boolean {
  return checker.getTypeAtLocation(directive).getConstructSignatures().some(signature => FORM_CALLBACKS.some(name => signature.getReturnType().getProperty(name)));
}
