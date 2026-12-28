import { CustomElement, WebComponent } from '@xaendar/core';
import { inject } from '@xaendar/di';
import { HttpClient } from '@xaendar/http';

/**
 * Starts requests nobody awaits, which end after the page.
 */
@WebComponent({
  selector: 'floating-page',
  templateUrl: './floating-page.xd.component.html'
})
export class FloatingPage extends CustomElement {
  public override onInit(): void {
    const http = inject(this, HttpClient);
    void http.json('api/slow');
    void Promise.reject(new Error('A promise nobody handles'));
  }
}
