import type { ExtensionRegistry } from '../registry/extension-registry.model';
import type { CompilerExtension } from './compiler-extension.type';
import type { CompilerExtensionSource } from './compiler-extension-source.type';

/**
 * The compiler extensions of a project, loaded (see `loadCompilerExtensions`).
 */
export type LoadedCompilerExtensions = {
  /**
   * The extensions, in the order they are applied: the ones listed in `xaendar.json`, then the ones of the packages of
   * Xaendar the project depends on, and the signals its dependencies declare, sorted by the name of their package.
   */
  readonly extensions: readonly CompilerExtension[];
  /**
   * The registry of the extensions, which every stage of the compilation takes: the same object for as long as the project
   * has the same extensions, so that the caches keyed by it stay valid.
   */
  readonly registry: ExtensionRegistry;
  /**
   * What identifies the extensions loaded: the packages and files they come from, with their versions and the time their
   * modules were modified at. Empty without extensions.
   */
  readonly fingerprint: string;
  /**
   * Where each extension comes from, in the same order.
   */
  readonly sources: readonly CompilerExtensionSource[];
  /**
   * The names of the dependencies providing an extension the project does not list, so not loaded: the tool loading the
   * extensions tells them (see `describeUnlistedExtensions`).
   */
  readonly unlisted: readonly string[];
};
