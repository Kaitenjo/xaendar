/**
 * The types of semantic token the language server declares in its legend: an extension colors a part of a template with
 * one of them only, the editor ignores any other.
 */
export type ExtensionSemanticTokenType = 'property' | 'event' | 'decorator' | 'variable' | 'function';
