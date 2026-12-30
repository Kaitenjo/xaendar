import { defineExtension, EXTENSION_API_VERSION } from '@xaendar/compiler/extension/define';
import { checkIconsModule } from './icon-module';
import { checkIconName, completeIconName, hoverIconName } from './icon-name';

export default defineExtension({
  name: '@acme/icons',
  apiVersion: EXTENSION_API_VERSION,
  directives: [{
    // The class and the module the templates import it from, never the selector
    module: '@acme/icons',
    name: 'IconDirective',
    check: checkIconName,
    editor: { complete: completeIconName, hover: hoverIconName }
  }],
  checkModule: checkIconsModule,
  // Only the files importing the package are parsed
  checkModuleImports: ['@acme/icons']
});
