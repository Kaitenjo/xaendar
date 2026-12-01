import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Components" page.
 */
@WebComponent({
  selector: 'page-essentials-components',
  styleUrl: '../../page.css',
  templateUrl: './components.xd.component.html'
})
export class EssentialsComponentsPage extends PageElement {}
