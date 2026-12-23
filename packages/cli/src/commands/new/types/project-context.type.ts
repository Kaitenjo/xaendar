import type { Style } from '../../../types/style.type';
import type { WorkspaceLibrary } from '../../../types/workspace-library.type';
import type { ProjectRendering } from './project-rendering.type';

/**
 * The context required to resolve all file contents when scaffolding
 * a new Xaendar project.
 */
export type ProjectContext = {
  /** 
   * The project name as provided by the user (e.g. `my-app`).
   */
  name: string;
  /**
   * The stylesheet format chosen for the project.
   */
  style: Style;
  /**
   * Where the project renders its pages: in the browser only, or on the server too (`xd new --ssr`).
   */
  rendering: ProjectRendering;
  /**
   * The library of the workspace the project tests, when `xd generate library` creates both: the project imports it
   * from its sources and renders its example component.
   */
  library?: WorkspaceLibrary;
  /**
   * Whether the project is translated (`xd new --i18n`): its `xaendar.json` gets an `i18n` section and its catalogs, the
   * project `@xaendar/i18n`, a root template using messages, and, rendering on the server, a `server.ts` serving each
   * language under its prefix.
   */
  i18n?: boolean;
};
