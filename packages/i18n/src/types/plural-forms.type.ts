/**
 * The forms of a plural `msgPlural` chooses from: a text for an exact number (`0`), one for a category of the language
 * (`one`, `few`…), and `other`, for any number no other form is for. The build reads them from the code, so each is a text
 * written there, `'like this'` or `` `like ${this}` ``, never a variable.
 */
export type PluralForms =
  & { readonly [Exact in number]: string }
  & { readonly [Category in Exclude<Intl.LDMLPluralRule, 'other'>]?: string }
  & {
    /**
     * The form of the numbers no other one is for.
     */
    readonly other: string;
  };
