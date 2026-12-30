/**
 * What the runtime checks in the value an expression binds to an attribute holding URLs (see `getUrlCheck`): `'link'` a
 * single URL running code, `'media'` the same where the browser shows it as an image, an audio or a video, `'list'` any
 * URL of a list (`srcset`, `ping`), `'resource'` also the origin of the resource the attribute loads into the page. Both
 * generators write the function of core checking it in the descriptor of the attribute (`url: _checkLinkUrl`), or a call of
 * it around the value they write; whether and how the runtime checks it is the `security` of the project, never of the
 * template.
 */
export type AttributeUrlCheck = 'link' | 'media' | 'list' | 'resource';
