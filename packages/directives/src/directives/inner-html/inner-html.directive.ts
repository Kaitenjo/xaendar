import type { InputSignal, Output } from '@xaendar/core';
import { _DEV_MODE, _getComponentRuntime, CustomDirective, Directive, Event, Property } from '@xaendar/core';
import { untracked } from '@xaendar/reactivity';
import { TemplateContentCheck } from '../../models/template-content-check/template-content-check.model';
import type { HtmlContent } from '../../types/html-content.type';
import type { HtmlSanitizeReport } from '../../types/html-sanitize-report.type';
import type { HtmlSanitizerOptions } from '../../types/html-sanitizer-options.type';
import type { HtmlSanitizer } from '../../types/html-sanitizer.type';
import { releaseHtml, renderHtml } from '../../utils/inner-html/inner-html.utils';
import { warnMisplacedTags } from '../../utils/misplaced-tags/misplaced-tags.utils';

/**
 * Renders an HTML as the content of the element it is applied to, which an interpolation, writing text, cannot do: the
 * equivalent of `[innerHTML]` of Angular. The element holds nothing else: write it empty, as a content the template
 * gave it would be replaced by the next HTML (in development, an error tells). The HTML is rendered again whenever it
 * changes, and on the server it is written into the page. A conditional binding that stops applying the directive
 * empties the element, while an element the template removes keeps its HTML, during its exit animation too.
 *
 * The HTML is sanitized by default, as Angular does (see `sanitizeHtml`): the elements, the attributes and the URLs that
 * can run code are removed. `options` changes what is kept, `sanitizer` replaces the sanitizer with one of the
 * application (DOMPurify), and an HTML trusted with `trustHtml` is rendered as it is. When something is removed, the
 * element dispatches `sanitized`, whose detail tells what.
 *
 * Where the browser supports Trusted Types, the HTML is written with the policy `xaendar#inner-html` once sanitized
 * here, with `xaendar#inner-html-unsafe` when trusted or sanitized by the application: a `Content-Security-Policy`
 * requiring Trusted Types lists the names it allows in its `trusted-types`.
 *
 * Apply it to an element that can hold the HTML: the tags with which the browser, reading the page the server rendered,
 * would close the element are removed, their content kept (a `div` in a `p`, a `tr` in a `td`, an `li` without its list
 * in a `div`); in development a warning names them. What holds the element is not known: a `div` of the HTML in a `span` closes a `p` around it, a link closes
 * a link.
 *
 * @example
 * ```html
 * @import { InnerHtmlDirective } from '@xaendar/directives'
 *
 * <article @@innerHtml(html="{post().body}") />
 * <article @@innerHtml(html="{post().body}" options="{withImages}" (sanitized)="logRemoved($event.detail)") />
 * <span @@innerHtml(html="{icon}") />
 * ```
 */
@Directive({
  selector: 'innerHtml'
})
export class InnerHtmlDirective extends CustomDirective<HTMLElement> {
  /**
   * The HTML to render: a string, sanitized, an HTML trusted with `trustHtml`, rendered as it is, or nothing (`null`,
   * `undefined`, the default `''`), which empties the element.
   */
  @Property<InputSignal<HtmlContent>>('')
  public accessor html!: InputSignal<HtmlContent>;
  /**
   * What the sanitizer keeps besides, or in place of, what it keeps by default: read once for each object, so create it
   * once (a constant, a field).
   */
  @Property<InputSignal<HtmlSanitizerOptions | undefined>>(undefined)
  public accessor options!: InputSignal<HtmlSanitizerOptions | undefined>;
  /**
   * The sanitizer to use in place of the one of the directive, `options` aside: what it returns is rendered as it is.
   */
  @Property<InputSignal<HtmlSanitizer | undefined>>(undefined)
  public accessor sanitizer!: InputSignal<HtmlSanitizer | undefined>;
  /**
   * Dispatched when the sanitizer of the directive removes something from the HTML, with what it removed: in the
   * browser only.
   */
  @Event()
  public accessor sanitized!: Output<HtmlSanitizeReport>;
  /**
   * In development, what finds the content the template gives the element, until the template rendered it or the
   * directive stops: `null` afterwards.
   */
  private _check: TemplateContentCheck | null = null;

  /**
   * Starts rendering the HTML: on the server, where the effects do not run, it is written once, into the page; in the
   * browser the effect writes it, and again at each change. The effect tracks the inputs only: the HTML is written and
   * `sanitized` dispatched untracked, so that the signals the custom elements of the HTML, the sanitizer or the listeners
   * read never render it again.
   */
  public onInit(): void {
    // Only a server gives the components a runtime creating them: a `window` is there in a spec rendering as it does
    if (_getComponentRuntime().createComponent) {
      this._renderHtml();
      return;
    }

    this.effect(() => {
      const html = this.html();
      const options = this.options();
      const sanitizer = this.sanitizer();
      untracked(() => this._render(html, options, sanitizer));
    });
    // The children the template gives the element follow, rendered after the directive starts: until then the check
    // follows the HTML, which an effect of the flush rendering the element may change
    if (_DEV_MODE) {
      const check = this._check = new TemplateContentCheck(this.element);
      queueMicrotask(() => {
        // Stopped meanwhile, the directive no longer renders into the element: the content it holds is not its own
        if (this._check === check) {
          this._check = null;
          check.assert();
        }
      });
    }
  }

  /**
   * Empties the element when a conditional binding no longer applies the directive while the element stays (see
   * `releaseHtml`), and stops the check of the content the template gives it.
   */
  public onDestroy(): void {
    this._check = null;
    releaseHtml(this.element);
  }

  /**
   * Renders the HTML, and reports what the sanitizer removed from it, with a warning in development for the tags the
   * element cannot hold.
   */
  private _render(html: HtmlContent, options: HtmlSanitizerOptions | undefined, sanitizer: HtmlSanitizer | undefined): void {
    this._check?.beforeWrite();
    const report = renderHtml(this.element, html, options, sanitizer);
    this._check?.afterWrite();
    if (report) {
      if (_DEV_MODE) {
        warnMisplacedTags(this.element, report, options);
      }

      this.sanitized.dispatch(report);
    }
  }

  /**
   * Renders the HTML of the inputs into the element.
   * @returns What the sanitizer of the directives removed, undefined when it removed nothing, or did not run.
   */
  private _renderHtml(): ReturnType<typeof renderHtml> {
    return renderHtml(this.element, this.html(), this.options(), this.sanitizer());
  }
}
