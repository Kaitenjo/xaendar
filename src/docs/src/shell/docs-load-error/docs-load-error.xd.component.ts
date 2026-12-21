import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { I18nService } from '../../core/i18n/i18n.service';

/**
 * The error page of the router: shown in place of a page whose module or texts cannot be loaded (the site was updated
 * since the document was opened, or the reader is offline), it offers to reload the site. It is part of the shell, so
 * that no module it would have to load could fail too.
 */
@WebComponent({
  selector: 'docs-load-error',
  styleUrl: './docs-load-error.xd.component.css',
  templateUrl: './docs-load-error.xd.component.html'
})
export class DocsLoadErrorComponent extends CustomElement {
  /**
   * The texts of the documentation, injected at the first read.
   */
  @Inject(I18nService)
  public accessor i18n!: I18nService;

  /**
   * Reloads the site: the document loads the modules of its last build.
   */
  public reload(): void {
    location.reload();
  }
}
