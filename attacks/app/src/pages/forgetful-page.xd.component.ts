import { CustomElement, WebComponent } from '@xaendar/core';
import { Inject } from '@xaendar/di';
import { HttpClient, httpResource } from '@xaendar/http';
import { signal } from '@xaendar/reactivity';

/**
 * Reads by itself an answer whose body never ends, and waits for nothing.
 */
@WebComponent({
  selector: 'forgetful-page',
  templateUrl: './forgetful-page.xd.component.html'
})
export class ForgetfulPage extends CustomElement {
  /**
   * The client.
   */
  @Inject(HttpClient)
  private accessor http!: HttpClient;

  /**
   * What the answer holds.
   */
  public readonly count = signal(0);

  /**
   * What the page waits for, meanwhile.
   */
  public readonly answer = httpResource<unknown>(() => 'api/me?ms=50', { owner: this });

  public override onInit(): void {
    void this.http.fetch('api/half').then(response => response.json()).then(() => this.count.set(1));
  }
}
