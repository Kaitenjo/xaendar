import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Injecting values" page of dependency injection.
 */
@WebComponent({
  selector: 'page-dependency-injection-injecting',
  styleUrl: '../../page.css',
  templateUrl: './injecting.xd.component.html'
})
export class DependencyInjectionInjectingPage extends PageElement {}
