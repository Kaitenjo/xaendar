import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Internationalization" page.
 *
 * Its catalogs, the output of the commands and the translated templates are the ones the tools write: the files in
 * `snippets/tools/internationalization` are run by `packages/cli/src/guide/internationalization-guide.spec.ts`.
 */
@WebComponent({
  selector: 'page-tools-internationalization',
  styleUrl: '../../page.css',
  templateUrl: './internationalization.xd.component.html'
})
export class ToolsInternationalizationPage extends PageElement {}
