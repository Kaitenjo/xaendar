import { WebComponent } from '@xaendar/core';
import { PageElement } from '../../page-element';

/**
 * The "Security manifesto" page: the attacks of the `SECURITY.md` of the repository, shorter, and what they found.
 */
@WebComponent({
  selector: 'page-reference-security',
  styleUrl: '../../page.css',
  templateUrl: './security.xd.component.html'
})
export class ReferenceSecurityPage extends PageElement {}
