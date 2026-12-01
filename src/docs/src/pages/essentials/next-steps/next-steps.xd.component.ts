import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Next steps" page.
 */
@WebComponent({
  selector: 'page-essentials-next-steps',
  styleUrl: '../../page.css',
  templateUrl: './next-steps.xd.component.html'
})
export class EssentialsNextStepsPage extends PageElement {}
