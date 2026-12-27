import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * A `@defer (interaction)`, whose content is rendered once the button of its `@placeholder` is clicked, with the mouse
 * or the keyboard, and then replaces it.
 */
@WebComponent({
  selector: 'ex-defer-interaction',
  styleUrl: './defer-interaction.css',
  templateUrl: './defer-interaction.xd.component.html'
})
export class DeferInteractionComponent extends CustomElement {}
