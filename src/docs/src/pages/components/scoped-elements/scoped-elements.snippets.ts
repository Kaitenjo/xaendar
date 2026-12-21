import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `scopes.ts`, shown by the page components/scoped-elements.
 */
export const SCOPED_ELEMENTS_SCOPES: SourceFile = {
  name: 'scopes.ts',
  lang: 'ts',
  code: `import { createScope } from '@xaendar/core';
import { AcmeButton, AcmeIcon, TooltipDirective } from '@acme/ui-v1';

// The name is the string: the templates write it before the tags and the selectors
export const legacy = createScope('legacy', {
  directives: { tooltip: TooltipDirective },
  elements: { 'acme-button': AcmeButton, 'acme-icon': AcmeIcon }
});`
};

/**
 * The snippet `toolbar.xd.component.ts`, shown by the page components/scoped-elements.
 */
export const SCOPED_ELEMENTS_CREATE_COMPONENT: SourceFile = {
  name: 'toolbar.xd.component.ts',
  lang: 'ts',
  code: `import { createComponent, CustomElement, WebComponent } from '@xaendar/core';
import { AcmeButton } from '@acme/ui-v1';
import { legacy } from '../scopes';

@WebComponent({
  selector: 'app-toolbar',
  templateUrl: './toolbar.xd.component.html'
})
export class ToolbarComponent extends CustomElement {
  public addLegacyButton(): void {
    // Created in the scope, under the name the scope gives it
    createComponent(AcmeButton, { owner: this, scope: legacy });
  }
}`
};
