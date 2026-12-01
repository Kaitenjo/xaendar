import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Dependency injection" page.
 */
@WebComponent({
  selector: 'page-patterns-dependency-injection',
  styleUrl: '../../page.css',
  templateUrl: './dependency-injection.xd.component.html'
})
export class PatternsDependencyInjectionPage extends PageElement {}
