import { membersOf } from '@xaendar/internals/dom';

/**
 * The types of `<input>` holding a line of text: the ones Enter submits the form from, and the ones that, being several
 * in a form with no submit button, keep it from being submitted.
 */
const TEXT_TYPES = /^(?:text|search|url|tel|email|password|number|week|month|time|date|datetime-local)$/;

/**
 * Tells whether an element is an `<input>` holding a line of text.
 *
 * @param element - The element.
 * @returns `true` for an `<input>` of text.
 */
export function isTextInput(element: EventTarget): element is HTMLInputElement {
  return element instanceof HTMLInputElement && TEXT_TYPES.test(element.type);
}

/**
 * Submits a form as the browser does for Enter in one of its native fields (implicit submission), which it does not do
 * for a field inside a component: clicks the first submit button of the form, a disabled one doing nothing; without one,
 * submits the form only when no other field of text is in it. Another component being a field counts as one, since
 * nothing tells what it holds.
 *
 * @param form - The form.
 * @param field - The component Enter was pressed in.
 */
export function submitImplicitly(form: HTMLFormElement, field: Element): void {
  const members = membersOf(form);
  let alone = true;
  for (const element of Array.from(members.elements)) {
    if ((element as HTMLButtonElement).type === 'submit') {
      (element as HTMLElement).click();
      return;
    }

    alone &&= element === field || !isTextInput(element) && !element.localName.includes('-');
  }

  if (alone) {
    members.requestSubmit();
  }
}
