import type { Program, TypeChecker } from 'typescript';
import type { ExtensionTypescript } from './extension-typescript.type';

/**
 * The TypeScript project of a template, as the tool asking an extension already has it: no program is created for the
 * extensions. The program and its checker are read the first time an extension asks for them.
 *
 * The object lives for one type-check of a template, or one request of the editor. What an extension computes from the
 * project is kept across them keyed by what it reads: a source file is the same object until its text changes, while the
 * program is another one whenever a file of the project does.
 *
 * @example
 * const ROUTES = new WeakMap<SourceFile, readonly string[]>();
 * const file = project.program.getSourceFile('/src/app.routes.ts');
 */
export type ExtensionProject = {
  /**
   * TypeScript, the version the tool runs: an extension never imports it.
   */
  readonly typescript: ExtensionTypescript;
  /**
   * The program holding the files of the project, and the code the template is type-checked with where it is.
   */
  readonly program: Program;
  /**
   * The checker of the program.
   */
  readonly checker: TypeChecker;
};
