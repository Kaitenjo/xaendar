import { _applyHostCallbacks } from '../host-callbacks/host-callbacks.util';
import { _installHostDirectives, type HostDirectiveHooks } from '../host-directive-hooks/host-directive-hooks.util';
import { _checkExposedFields, _createHostDirectives, _resolveHostDirectives } from '../host-directives/host-directives.util';

/**
 * What applies the host directives to the components.
 */
const HOST_DIRECTIVE_HOOKS: HostDirectiveHooks = {
  resolve: _resolveHostDirectives,
  create: _createHostDirectives,
  checkFields: _checkExposedFields,
  applyCallbacks: _applyHostCallbacks
};

/**
 * Installs what applies the host directives to the components. `@xaendar/build-tools` writes a call to it at the top of
 * the modules of the components declaring `hostDirectives`, before their classes: an application whose components declare
 * none bundles none of that code, whatever directives its templates apply. A component compiled in any other way, as in a
 * spec of the framework, calls it itself.
 */
export function _enableHostDirectives(): void {
  _installHostDirectives(HOST_DIRECTIVE_HOOKS);
}
