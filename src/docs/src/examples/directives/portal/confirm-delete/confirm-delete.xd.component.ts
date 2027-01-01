import { CustomElement, WebComponent } from '@xaendar/core';
import { openDialog } from '@xaendar/directives';
import { signal } from '@xaendar/reactivity';
import { ConfirmDialogComponent } from './confirm-dialog.xd.component';

/**
 * A list of files, each one deleted once a dialog confirms it.
 */
@WebComponent({
  selector: 'ex-confirm-delete',
  styleUrl: './confirm-delete.css',
  templateUrl: './confirm-delete.xd.component.html'
})
export class ConfirmDeleteComponent extends CustomElement {
  /**
   * The names of the files.
   */
  public readonly files = signal(['report.pdf', 'photo.png', 'notes.txt']);

  /**
   * Deletes a file, once the user confirms.
   *
   * @param file - The name of the file.
   */
  public async delete(file: string): Promise<void> {
    const confirmed = await openDialog(ConfirmDialogComponent, {
      owner: this,
      role: 'alertdialog',
      label: 'Delete a file',
      description: `Delete ${file}?`,
      closedBy: 'any',
      properties: [{ file: () => file }]
    });
    // `undefined` when the dialog is dismissed, with Escape or a click outside it
    if (confirmed) {
      this.files.update(files => files.filter(name => name !== file));
    }
  }
}
