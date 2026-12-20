import { WebComponent } from '@xaendar/core';
import type { SourceFile } from '../../../core/sources/source-files.utils';
import templateCode from '../../../examples/tools/testing/counter/counter.xd.component.html?raw';
import specCode from '../../../examples/tools/testing/counter/counter.xd.component.spec.ts?raw';
import componentCode from '../../../examples/tools/testing/counter/counter.xd.component.ts?raw';
import { PageElement } from '../../page-element';

/**
 * The "Testing" page.
 *
 * The counter and its spec are read from an example of the site, whose specs run it: the spec on the page is one that
 * passes.
 */
@WebComponent({
  selector: 'page-tools-testing',
  styleUrl: '../../page.css',
  templateUrl: './testing.xd.component.html'
})
export class ToolsTestingPage extends PageElement {
  /**
   * The class of the counter the spec tests.
   */
  public readonly component: SourceFile = { name: 'counter.xd.component.ts', lang: 'ts', code: componentCode };
  /**
   * The template of the counter.
   */
  public readonly template: SourceFile = { name: 'counter.xd.component.html', lang: 'html', code: templateCode };
  /**
   * The spec of the counter.
   */
  public readonly spec: SourceFile = { name: 'counter.xd.component.spec.ts', lang: 'ts', code: specCode };
}
