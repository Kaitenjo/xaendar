import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Selectors and registration" page.
 */
@WebComponent({
  selector: 'page-components-registration',
  styleUrl: '../../page.css',
  templateUrl: './registration.xd.component.html'
})
export class ComponentsRegistrationPage extends PageElement {}
