import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Providers" page of dependency injection.
 */
@WebComponent({
  selector: 'page-dependency-injection-providers',
  styleUrl: '../../page.css',
  templateUrl: './providers.xd.component.html'
})
export class DependencyInjectionProvidersPage extends PageElement {}
