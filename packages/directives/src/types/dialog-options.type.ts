import type { CreateComponentOptionsWithOptionalTarget, CustomDirective, CustomElement } from '@xaendar/core';

/**
 * The options of `openDialog`: the ones of `createComponent`, but for the target, which is the dialog, and how the dialog
 * is.
 *
 * @template Component - The component shown in the dialog.
 * @template Directives - The custom directives applied to the component, one per item of `directives`.
 */
export type DialogOptions<Component extends CustomElement, Directives extends readonly CustomDirective[] = CustomDirective[]> =
  Omit<CreateComponentOptionsWithOptionalTarget<Component, Directives>, 'target'> & {
    /**
     * The component or the directive opening the dialog, which closes it, without an answer, once it is destroyed or
     * The component or the directive opening the dialog, which closes it, without an answer, once it is destroyed or
     * leaves the page, kept by a `keepAlive` or removed with the DOM APIs, and whose services of `@xaendar/di` the
     * component shown finds. Out of the page already, after an `await`, it shows no dialog. Without one the dialog stays
     * until it is closed, and only the services of the root are found.
     */
    owner?: CustomElement | CustomDirective;
    /**
     * The name of the dialog for the screen readers (`aria-label`).
     */
    label?: string;
    /**
     * The class of the `<dialog>`, for the stylesheet of the document: the one of the component does not reach it.
     */
    dialogClass?: string;
    /**
     * What closes the dialog besides the component (`closedby`): Escape and the gesture of the system by default
     * (`closerequest`), a click outside it too (`any`), or nothing (`none`), in the browsers without the attribute too.
     */
    closedBy?: 'any' | 'closerequest' | 'none';
  };
