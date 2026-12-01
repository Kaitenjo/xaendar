import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Theming" page.
 */
@WebComponent({
  selector: 'page-patterns-theming',
  styleUrl: '../../page.css',
  templateUrl: './theming.xd.component.html'
})
export class PatternsThemingPage extends PageElement {}
