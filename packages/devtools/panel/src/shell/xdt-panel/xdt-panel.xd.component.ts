import { CustomElement, HostListener, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { isExtension } from '../../core/panel-connection/panel-connection';
import { PanelStore, type PanelTab } from '../../core/panel-store/panel-store';

/**
 * The panel: the button choosing an element in the page, the views, and the one shown.
 */
@WebComponent({
  selector: 'xdt-panel',
  styleUrl: './xdt-panel.xd.component.css',
  templateUrl: './xdt-panel.xd.component.html'
})
export class XdtPanelComponent extends CustomElement {
  /**
   * What the panel knows of the application.
   */
  @Inject(PanelStore)
  public accessor store!: PanelStore;
  /**
   * The views.
   */
  public readonly tabs: readonly { readonly id: PanelTab, readonly label: string }[] = [
    { id: 'components', label: 'Components' },
    { id: 'updates', label: 'Updates' },
    { id: 'hydration', label: 'Hydration' }
  ];
  /**
   * Whether the panel closes itself: the browser closes the one of the extension.
   */
  public readonly closable = !isExtension();

  /**
   * Starts choosing an element in the page, or stops.
   */
  public togglePicking(): void {
    this.store.send({ type: 'pick', active: !this.store.picking() });
  }

  /**
   * Closes the panel.
   */
  public close(): void {
    this.store.send({ type: 'close' });
  }

  /**
   * Stops choosing an element: the page does not hear the keys pressed in the panel.
   */
  @HostListener('document:keydown.escape')
  public stopPicking(): void {
    if (this.store.picking()) {
      this.store.send({ type: 'pick', active: false });
    }
  }

  /**
   * Closes the panel with the shortcut that opens it.
   */
  @HostListener('document:keydown.alt.shift.code.keyx')
  public closeWithShortcut(): void {
    if (this.closable) {
      this.close();
    }
  }
}
