import { msg, msgPlural } from '@xaendar/i18n';

export function describe(user: { name: string, unread: number }): string {
  return msg`${user.name} has ${user.unread} unread messages`;
}

export function describeDeleted(count: number): string {
  return msgPlural(count, {
    0: 'No files deleted',
    one: `${count} file deleted`,
    other: `${count} files deleted`
  }, { id: 'files.deleted' });
}

export const SAVED = msg({ id: 'form.saved', description: 'Shown after a save' })`Saved`;
