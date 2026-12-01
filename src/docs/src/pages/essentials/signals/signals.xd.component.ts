import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Reactivity with signals" page.
 */
@WebComponent({
  selector: 'page-essentials-signals',
  styleUrl: '../../page.css',
  templateUrl: './signals.xd.component.html'
})
export class EssentialsSignalsPage extends PageElement {}
