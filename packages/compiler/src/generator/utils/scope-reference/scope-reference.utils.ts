import type { CompilerContext } from '../../../models/compiler-context/compiler-context.model';
import type { ComponentOrDirectiveMetadata } from '../../../types/component-or-directive-metadata.type';

/**
 * Returns the expression the generated code reads the scope of an element or of a directive with
 * (`<legacy:acme-button>`, `@@legacy:tooltip`): the name the template imports the scope with, whose import is marked as
 * read, so that the module imports it. Shared with `ssr-compiler`.
 *
 * @param metadata - The metadata found by the qualified selector, the copy holding the scope (see
 *   `resolveTemplateImports`), `undefined` when the template imports no scope holding it.
 * @param selector - The qualified selector, of the element or of the directive (`legacy:tooltip`).
 * @param context - The context of the generation, which knows the imports of the template.
 * @returns The expression.
 * @throws When the template imports no scope holding the element or the directive.
 */
export function readScopeReference(metadata: ComponentOrDirectiveMetadata | undefined, selector: string, context: Pick<CompilerContext, 'getImportedIdentifier'>): string {
  const local = metadata?.scope?.local;
  const imported = local === undefined ? undefined : context.getImportedIdentifier(local);
  if (!imported) {
    throw new Error(`${selector} names a scope the template does not import, or one not holding it: import the scope created with createScope`);
  }

  imported.used = true;
  return imported.expression;
}
