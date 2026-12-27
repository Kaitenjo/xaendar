import { getWebComponentDeclarations, readHostDirectives } from '@xaendar/compiler';
import { type ClassLikeDeclaration, type Expression, isClassLike, isPropertyDeclaration, type Program, type Symbol, SyntaxKind, type TypeChecker } from 'typescript';
import type { LibraryAnalysis } from '../../types/library-analysis.type';
import type { LibraryElement } from '../../types/library-element.type';
import { toElementSource } from '../library-custom-elements/library-custom-elements.utils';

/**
 * The callbacks the browser calls on a form-associated element: a host directive declaring one makes its component
 * such an element, as `@WebComponent` does when it defines the class.
 */
const FORM_CALLBACKS: readonly string[] = ['formAssociatedCallback', 'formDisabledCallback', 'formResetCallback', 'formStateRestoreCallback'];

/**
 * Finds the elements of a library the browser takes for fields of a form, which it disables, names and gives to a form
 * by their attributes `disabled`, `name` and `form`: the ones whose class, or an ancestor, declares a static
 * `formAssociated` or a host directive with a callback of the forms (`FormAssociatedDirective` of `@xaendar/forms`).
 *
 * @param analysis - What the build reads of the sources of the library.
 * @param elements - The elements of the library.
 * @param program - The program of the library.
 * @returns Their tags.
 */
export function collectFormFields(analysis: LibraryAnalysis, elements: readonly LibraryElement[], program: Program): ReadonlySet<string> {
  const checker = program.getTypeChecker();
  const fields = new Set<string>();
  for (let i = 0; i < elements.length; i++) {
    const { selector, module, className } = elements[i];
    const { klass, symbol } = toElementSource(analysis.entries[module], className, analysis.base, program);
    if (isFormAssociated(symbol, klass, checker) || hasFormDirective(klass, checker)) {
      fields.add(selector);
    }
  }

  return fields;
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
 * Tells whether a component, or an ancestor, declares a host directive with a callback of the forms.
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
