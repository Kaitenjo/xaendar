/*
  The entry `@xaendar/router/compiler`, for Node: the compiler extension of the package. The main entry, which an application
  bundles, imports none of it.
*/
import { routerExtension } from './constants/router-extension.constant';

export { routerExtension };

// The module the compiler loads from `xaendar.compilerExtension`: its default export is the extension
export default routerExtension;
