import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Writing a compiler extension" page.
 *
 * Its example is a package of files in `snippets/tools/compiler-extension`, whose spec runs in the specs of
 * `@xaendar/ssr-compiler` (`compiler-extension-guide.spec.ts`): the code on the page compiles as it says.
 */
@WebComponent({
  selector: 'page-tools-compiler-extensions',
  styleUrl: '../../page.css',
  templateUrl: './compiler-extensions.xd.component.html'
})
export class ToolsCompilerExtensionsPage extends PageElement {}
