import type { I18nMode } from '../../../types/i18n-mode.type';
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
   * How the project speaks its languages, when it is translated (`xd new --i18n [mode]`): its `xaendar.json` gets an `i18n` section and its catalogs, the
   * project `@xaendar/i18n`, a root template using messages, and, rendering on the server, a `server.ts` serving each
   * language under its prefix. In the mode `runtime` its `bootstrap.ts`, its `entry-server.ts`, its `server.ts` and its root
   * component are the ones of an application holding every language, which its user changes in the page.
   */
  i18n?: I18nMode;
};
