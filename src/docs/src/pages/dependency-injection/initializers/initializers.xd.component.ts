import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Initializers and rendering" page of dependency injection.
 */
@WebComponent({
  selector: 'page-dependency-injection-initializers',
  styleUrl: '../../page.css',
  templateUrl: './initializers.xd.component.html'
})
export class DependencyInjectionInitializersPage extends PageElement {}
