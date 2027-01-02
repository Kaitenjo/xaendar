import { CustomDirective, Directive, HostListener } from '@xaendar/core';

// <div @@zoom>…</div>
@Directive({ selector: 'zoom' })
export class ZoomDirective extends CustomDirective {
  @HostListener('wheel', { passive: true })
  public onWheel(event: WheelEvent): void {
    console.log(event.deltaY);
  }
}
