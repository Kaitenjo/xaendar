import { WebComponent } from '@xaendar/core';
import { PageElement } from '../page-element';

/**
 * The "Tutorial: a todo app" page.
 */
@WebComponent({
  selector: 'page-tutorial',
  styleUrl: '../page.css',
  templateUrl: './tutorial.xd.component.html'
})
export class TutorialPage extends PageElement {}
