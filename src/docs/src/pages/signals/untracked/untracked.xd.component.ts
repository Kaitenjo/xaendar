import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Reading without tracking" page.
 */
@WebComponent({
  selector: 'page-signals-untracked',
  styleUrl: '../../page.css',
  templateUrl: './untracked.xd.component.html'
})
export class SignalsUntrackedPage extends PageElement {}
