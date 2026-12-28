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
  /**
   * The options of the extensions for this compilation, by name (see `CompileOptions.extensionOptions`): the code of the
   * browser and of the server is generated from what their transforms return, the text of the type-check from the
   * template as it is written. What the transforms report goes among the diagnostics.
   */
  readonly extensionOptions?: Readonly<Record<string, unknown>>;
};
