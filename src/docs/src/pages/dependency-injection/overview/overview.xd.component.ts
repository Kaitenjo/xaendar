import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Dependency injection" overview page.
 */
@WebComponent({
  selector: 'page-dependency-injection-overview',
  styleUrl: '../../page.css',
  templateUrl: './overview.xd.component.html'
})
export class DependencyInjectionOverviewPage extends PageElement {}
