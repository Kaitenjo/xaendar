import { CustomElement, WebComponent } from '@xaendar/core';
import { virtualRows } from '@xaendar/directives';
import { signal } from '@xaendar/reactivity';

/**
 * What the messages say, some of them on more lines.
 */
const TEXTS = [
  'Build started.',
  'All the specs passed. The coverage report is attached to the run, with the files changed since the last one listed first.',
  'Deployed to staging.',
  'Two reviewers approved the change. It is merged once the checks end, and the branch is deleted right after. Nobody has to do anything else.'
];

/**
 * A log of messages of different heights, opened at the last one.
 */
@WebComponent({
  selector: 'ex-activity-log',
  styleUrl: './activity-log.css',
  templateUrl: './activity-log.xd.component.html'
})
export class ActivityLogComponent extends CustomElement {
  /**
   * The messages, the last one at the end.
   */
  public readonly messages = signal(Array.from({ length: 5000 }, (_, id) => this._createMessage(id)));

  /**
   * The messages in view: 60 pixels are expected of the ones not measured yet.
   */
  public readonly rows = virtualRows(() => this.messages(), { size: 60, measure: true });

  /**
   * Opens the log at the last message.
   */
  public onInit(): void {
    this._showLast();
  }

  /**
   * Adds a message and shows it.
   */
  public add(): void {
    this.messages.update(messages => [...messages, this._createMessage(messages.length)]);
    this._showLast();
  }

  /**
   * Scrolls to the last message.
   */
  private _showLast(): void {
    this.rows.scrollTo(this.messages().length - 1, { block: 'end' });
  }

  /**
   * Creates a message.
   *
   * @param id - Its number.
   * @returns The message.
   */
  private _createMessage(id: number): { id: number, text: string } {
    return { id, text: TEXTS[id % TEXTS.length]! };
  }
}
