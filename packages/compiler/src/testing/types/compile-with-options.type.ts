import type { ServerCompiler } from './server-compiler.type';

/**
 * The options of `compileWith`.
 */
export type CompileWithOptions = {
  /**
   * The signal members of the component the template is compiled for, none by default.
   */
  readonly signals?: string[];
  /**
   * Generates the code of the server too: `compileServer` of `@xaendar/ssr-compiler`. Without it `server` is left
   * out of the result.
   */
  readonly server?: ServerCompiler;
};
