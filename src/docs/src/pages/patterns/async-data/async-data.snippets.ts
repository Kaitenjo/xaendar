import type { SourceFile } from '../../../core/sources/source-files.utils';

/**
 * The snippet `load-on-input.ts`, shown by the page patterns/async-data.
 */
export const LOAD_ON_INPUT: SourceFile = {
  name: 'load-on-input.ts',
  lang: 'ts',
  code: `/**
 * A card loading its user whenever the id changes.
 */
@WebComponent({ selector: 'ex-user-card', templateUrl: './user-card.xd.component.html' })
export class UserCardComponent extends CustomElement {
  /**
   * The id of the user to show.
   */
  @Property(0)
  public accessor userId!: InputSignal<number>;
  /**
   * The user, loaded again whenever userId changes: the resource starts once the card is connected, its input set,
   * and aborts the request in progress when the card is destroyed.
   */
  public readonly user = resource(
    () => this.userId(),
    ({ params, abortSignal }) => fetchUser(params, abortSignal),
    { owner: this }
  );
}`
};

/**
 * The snippet `reload-and-set.ts`, shown by the page patterns/async-data.
 */
export const RELOAD_AND_SET: SourceFile = {
  name: 'reload-and-set.ts',
  lang: 'ts',
  code: `/**
 * The tasks of the list, an empty list while they load.
 */
public readonly tasks = resource(
  () => this.listId(),
  ({ params, abortSignal }) => fetchTasks(params, abortSignal),
  { owner: this, defaultValue: [] }
);

/**
 * Adds a task at once, then saves it: the list shown is the local one until the server answers, then the one it sends.
 *
 * @param title - The title of the task.
 */
public async add(title: string): Promise<void> {
  this.tasks.update(tasks => [...tasks, { title, done: false }]);
  try {
    await saveTask(this.listId(), title);
  } finally {
    this.tasks.reload();
  }
}`
};
