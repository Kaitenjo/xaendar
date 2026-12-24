import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `collapse.directive.ts`, shown by the page directives/animations and the API reference of core.
 */
export const LEAVE_HANDLER_DIRECTIVE: SourceFile = {
  name: 'collapse.directive.ts',
  lang: 'ts',
  code: `import { CustomDirective, Directive, onLeave } from '@xaendar/core';

/**
 * Collapses the element as it leaves: its height goes to zero, and the rows below it move up smoothly.
 */
@Directive({ 
  selector: 'exCollapse'
})
export class CollapseDirective extends CustomDirective<HTMLElement> {
  /**
   * Registers the exit while the directive starts, on its own element.
   */
  public onInit(): void {
    onLeave(this.element, element => {
      const height = \`\${element.getBoundingClientRect().height}px\`;
      // The element stays in the DOM until the promise settles: at most 5 seconds
      return element.animate([{ height, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 200, fill: 'forwards' })
        .finished.then(() => undefined);
    });
  }
}`
};

/**
 * The snippet `slide-row.ts`, shown by the page directives/animations.
 */
export const SLIDE_ROW: SourceFile = {
  name: 'slide-row.ts',
  lang: 'ts',
  code: `import type { MoveOffset } from '@xaendar/directives';

/**
 * Slides a row from where it was: <li @@animation(move="{slideRow}")>.
 *
 * @param element - The row, already in its new place.
 * @param offset - Where it was, from where it is.
 * @returns The animation, which the directive cancels when the row moves again before it ends.
 */
export function slideRow(element: HTMLElement, { x, y }: MoveOffset): Animation {
  // Longer for a longer way, up to half a second
  const duration = Math.min(500, 150 + Math.hypot(x, y) / 2);
  return element.animate({ translate: [\`\${x}px \${y}px\`, '0px 0px'] }, { duration, easing: 'ease-out' });
}`
};

/**
 * The snippet `tabs.component.ts`, shown by the page directives/animations.
 */
export const VIEW_TRANSITION: SourceFile = {
  name: 'tabs.component.ts',
  lang: 'ts',
  code: `public select(tab: string): void {
  // The @switch reading the signal has rendered by the time the browser looks at the new view
  document.startViewTransition(() => this.tab.set(tab));
}`
};
