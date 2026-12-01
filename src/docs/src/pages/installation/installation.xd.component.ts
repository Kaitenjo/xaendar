import { WebComponent } from '@xaendar/core';
import { PageElement } from '../page-element';

/**
 * The "Installation" page.
 */
@WebComponent({
  selector: 'page-installation',
  styleUrl: '../page.css',
  templateUrl: './installation.xd.component.html'
})
export class InstallationPage extends PageElement {}
