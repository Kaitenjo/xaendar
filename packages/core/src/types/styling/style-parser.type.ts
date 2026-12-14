/**
 * Parses the declarations of a style string as the browser reads them (see `parseStyleDeclarations` of
 * `@xaendar/internals`): the name and the value of each one, in a flat array, `undefined` when the string declares none.
 * The bindings of `style` strings carry it (`_RenderStyling.parse`, `HostAttributeBinding.parse`), so that only the
 * applications binding one link the parser.
 */
export type StyleParser = (text: string) => string[] | undefined;
