/**
 * Where the values of a type hold text only, `null` and `undefined` aside, written with the shape of the values: `'string'` for a
 * text, a list of one for the elements of an array, the members of an object by name, the ones holding anything else left out
 * (`[{ id: 'string' }]` for `{ id: string, size: number }[]`).
 */
export type TextPlaces = 'string' | [TextPlaces] | { [member: string]: TextPlaces };
