import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "SVG and MathML" page.
 */
@WebComponent({
  selector: 'page-templates-svg-mathml',
  styleUrl: '../../page.css',
  templateUrl: './svg-mathml.xd.component.html'
})
export class TemplatesSvgMathmlPage extends PageElement {}
