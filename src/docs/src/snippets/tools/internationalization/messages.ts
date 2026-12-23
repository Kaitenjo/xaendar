import { msg } from '@xaendar/i18n';

export function describe(user: { name: string, unread: number }): string {
  return msg`${user.name} has ${user.unread} unread messages`;
}

export const SAVED = msg({ id: 'form.saved', description: 'Shown after a save' })`Saved`;
