import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Tokens" page of dependency injection.
 */
@WebComponent({
  selector: 'page-dependency-injection-tokens',
  styleUrl: '../../page.css',
  templateUrl: './tokens.xd.component.html'
})
export class DependencyInjectionTokensPage extends PageElement {}
