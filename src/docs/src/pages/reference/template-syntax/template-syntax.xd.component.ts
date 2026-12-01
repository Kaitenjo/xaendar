import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Template syntax cheat sheet" page.
 */
@WebComponent({
  selector: 'page-reference-template-syntax',
  styleUrl: '../../page.css',
  templateUrl: './template-syntax.xd.component.html'
})
export class ReferenceTemplateSyntaxPage extends PageElement {}
