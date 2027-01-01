import { createFixture, destroyFixtures } from '@xaendar/core/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfirmDeleteComponent } from './confirm-delete.xd.component';
import type { ConfirmDialogComponent } from './confirm-dialog.xd.component';

describe('ConfirmDeleteComponent', () => {
  afterEach(() => destroyFixtures());

  /**
   * Asks to delete the first file, the dialog closed as given.
   */
  async function deleteFirst(close: (dialog: HTMLDialogElement) => void): Promise<string[]> {
    const fixture = createFixture(ConfirmDeleteComponent);
    await fixture.whenStable();
    fixture.query<HTMLButtonElement>('button')!.click();
    await fixture.whenStable();

    const dialog = document.querySelector('dialog')!;
    expect([dialog.role, dialog.ariaLabel, dialog.ariaDescription]).toEqual(['alertdialog', 'Delete a file', 'Delete report.pdf?']);
    expect((dialog.firstElementChild as ConfirmDialogComponent).shadowRoot!.querySelector('strong')!.textContent).toBe('report.pdf');
    close(dialog);
    await fixture.whenStable();
    expect(document.querySelector('dialog')).toBeNull();
    return fixture.element.files();
  }

  it('deletes the file once the dialog confirms it', async () => {
    expect(await deleteFirst(dialog => dialog.firstElementChild!.shadowRoot!.querySelectorAll('button')[1].click())).toEqual(['photo.png', 'notes.txt']);
  });

  it('keeps the file when the dialog is dismissed', async () => {
    expect(await deleteFirst(dialog => dialog.close())).toHaveLength(3);
  });
});
