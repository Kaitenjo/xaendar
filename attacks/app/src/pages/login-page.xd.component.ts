import { CustomElement, WebComponent } from '@xaendar/core';

/**
 * Where the guards send a visitor who has not logged in.
 */
@WebComponent({
  selector: 'login-page',
  templateUrl: './login-page.xd.component.html'
})
export class LoginPage extends CustomElement {}
