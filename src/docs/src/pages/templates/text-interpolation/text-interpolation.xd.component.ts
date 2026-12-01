import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Text interpolation" page.
 */
@WebComponent({
  selector: 'page-templates-text-interpolation',
  styleUrl: '../../page.css',
  templateUrl: './text-interpolation.xd.component.html'
})
export class TemplatesTextInterpolationPage extends PageElement {}
