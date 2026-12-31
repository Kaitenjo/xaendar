/**
 * What reads the members of a form from its prototype (see {@link membersOf}), shared by every form.
 */
const FORM_MEMBERS: ProxyHandler<HTMLFormElement> = {
  get(form, name) {
    // A field is no function: what the form gives as one is its method
    const method: unknown = Reflect.get(form, name);
    const member: unknown = typeof method === 'function' ? method : Reflect.get(HTMLFormElement.prototype, name, form);
    return typeof member === 'function' ? member.bind(form) : member;
  }
};

/**
 * Gives what the packages read the members of the DOM of a node from (`membersOf(parentNode).insertBefore(…)`): the node
 * itself or, for a `<form>`, a view of it reading them from its prototype. A form gives its field named, or identified,
 * as one of its members in place of the member (`<input name="getAttribute">`), and the names of the fields may come
 * from the data: read from the form, any of them would stop the render or the hydration of the page, or make a walk up
 * the tree go back and forth between the form and its field for good.
 *
 * Every member read of a node a template may render as a form goes through it. The view is only read, never kept nor
 * given to the DOM, which wants the form; what the runtime keeps on the elements under its symbols, which no field hides,
 * is read from the element.
 *
 * @template T - The type of the node.
 * @param node - The node, `null` or `undefined` for none.
 * @returns What holds its members, nothing for no node.
 */
export function membersOf<T extends EventTarget | null | undefined>(node: T): T {
  /*
    The name first, for speed: the runtime of the components asks for every node it inserts, removes or binds, and
    `instanceof` alone costs more than twice as much. The name of a form is no string when a field hides it, and a text
    has none.
    The server DOM has one class for every element, whose members no field hides
  */
  const localName: unknown = (node as Partial<Element> | null | undefined)?.localName;
  return (localName === 'form' || typeof localName === 'object') && node instanceof HTMLFormElement && HTMLFormElement !== HTMLElement as unknown ? new Proxy<HTMLFormElement>(node, FORM_MEMBERS) as EventTarget as T : node;
}
