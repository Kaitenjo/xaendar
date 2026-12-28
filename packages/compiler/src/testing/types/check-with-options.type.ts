import type { CompilerOptions } from 'typescript';

/**
 * The options of `checkWith`.
 */
export type CheckWithOptions = {
  /**
   * The files of the project, by their path relative to its folder: the ones the template imports
   * (`{ 'links.ts': '@Directive({ selector: \'link\' }) export class LinkDirective { … }' }`), and the ones the extension reads.
   * A package is a folder of `node_modules`, or a path of the `compilerOptions`. `@xaendar/core` is a small stand-in unless
   * the options give it a path.
   */
  readonly files?: Readonly<Record<string, string>>;
  /**
   * The members of the component of the template (`path = '/users';`), as its class writes them; none by default.
   */
  readonly members?: string;
  /**
   * Options of TypeScript added to the ones of the project, which is strict: the `paths` of the packages the files import, for
   * instance, with absolute targets.
   */
  readonly compilerOptions?: CompilerOptions;
};
