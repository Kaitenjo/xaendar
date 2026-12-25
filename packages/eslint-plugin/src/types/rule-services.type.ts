import type { ParserServicesWithTypeInformation, TSESLint } from '@typescript-eslint/utils';

/**
 * What the analysis of the code reads: the source and the types of its nodes.
 */
export type RuleServices = {
  /**
   * The source of the file, with its scopes.
   */
  readonly sourceCode: Readonly<TSESLint.SourceCode>;
  /**
   * The types of the nodes, by TypeScript.
   */
  readonly types: ParserServicesWithTypeInformation;
};
