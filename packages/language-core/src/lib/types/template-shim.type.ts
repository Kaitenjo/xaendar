import type { ProjectLanguageService } from '../language-service/language-service';

/**
 * A type-check shim registered for a template (see `createShim`).
 */
export type TemplateShim = {
  /**
   * The language service of the project whose program holds the shim.
   */
  readonly project: ProjectLanguageService;
  /**
   * The path of the shim.
   */
  readonly path: string;
};
