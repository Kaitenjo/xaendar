import type { ExtensionDiagnosticsContext } from './extension-diagnostics-context.type';
import type { ExtensionDiagnostic } from './extension-diagnostic.type';

/**
 * What an extension reports about a template that compiles (`ExtensionEditor.diagnostics`), besides the errors of its
 * parser and type-check, which reach the editor on their own: what the files of the project say about the template. It is
 * called for every analysis of the template (every pause of the user typing): it must be cheap, reading what it needs once
 * per change of the file, and never block.
 *
 * @param context - The template.
 * @returns The problems, none when the template is right.
 */
export type ExtensionDiagnosticsFunction = (context: ExtensionDiagnosticsContext) => readonly ExtensionDiagnostic[] | undefined;
