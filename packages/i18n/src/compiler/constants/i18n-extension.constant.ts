import { defineExtension, EXTENSION_API_VERSION } from '@xaendar/compiler/extension';
import { colorI18nBlock } from '../states/color-i18n-block.state';
import { colorI18nElement } from '../states/color-i18n-element.state';
import { completeI18nAttributes } from '../states/complete-i18n-attributes.state';
import { defineI18nBlock } from '../states/define-i18n-block.state';
import { defineI18nElement } from '../states/define-i18n-element.state';
import { diagnoseI18n } from '../states/diagnose-i18n.state';
import { generateI18nBlock } from '../states/generate-i18n-block.state';
import { generateServerI18nBlock } from '../states/generate-server-i18n-block.state';
import { hoverI18nBlock } from '../states/hover-i18n-block.state';
import { hoverI18nElement } from '../states/hover-i18n-element.state';
import { parseI18nBlock } from '../states/parse-i18n-block.state';
import { transformI18n } from '../states/transform-i18n.state';
import { transformI18nModule } from '../states/transform-i18n-module.state';
import { typeCheckI18nBlock } from '../states/type-check-i18n-block.state';
import { assertI18nMessage, takeI18n } from '../utils/i18n-marker/i18n-marker.utils';
import { I18N_EXTENSION_NAME } from './i18n-extension-name.constant';
import { PLURAL_BLOCK } from './plural-block.constant';
import { SELECT_BLOCK } from './select-block.constant';

/**
 * What the template needs of `@xaendar/i18n` at runtime for a `@plural`: the category of a number in the locale of the
 * application, a signal the block reads.
 */
const PLURAL_CATEGORY_IMPORT = { module: '@xaendar/i18n', names: ['pluralCategory as _pluralCategory'], kinds: ['plural'] } as const;

/**
 * The compiler extension of `@xaendar/i18n`: it reserves the `i18n` and `i18n.<attribute>` attributes of the elements,
 * which mark the messages of a template, validates them and takes them out of the attributes, so that the code generated
 * is the one of the template without them, and it adds the `@plural` and `@select` blocks, which are a message each,
 * their branches the forms of the text, and gives the editor what it knows of them: the completions of the attributes and of
 * their values, the hover and the definition of a message (its id, its text, its placeholders, its translations in the
 * catalogs of the project), the colors of the markers and the keywords, and the diagnostics of the translations a template's
 * messages lack or have wrong. A project gets it by installing the package (see `xaendar.compilerExtension` in
 * its `package.json`): without it `i18n` is an ordinary attribute, an input a component may name so, and `@plural` and
 * `@select` are unknown keywords.
 *
 * `extractMessages` reads the messages of the templates it parsed, and `extractCodeMessages` the ones of the modules that
 * write them with `msg`. A compilation given the options of the extension (`I18nCatalogOptions`) writes them as its catalog
 * translates them, in the templates (`transform`) and in the modules of the project (`transformModule`), or, with
 * `mode: 'runtime'`, as lookups in the catalog of the `locale` signal.
 */
export const i18nExtension = defineExtension({
  name: I18N_EXTENSION_NAME,
  apiVersion: EXTENSION_API_VERSION,
  element: { names: ['i18n'], attributes: takeI18n, content: assertI18nMessage },
  lexer: { blocks: [PLURAL_BLOCK, SELECT_BLOCK] },
  parser: { plural: parseI18nBlock, select: parseI18nBlock },
  transform: transformI18n,
  transformModule: transformI18nModule,
  typeCheck: { plural: typeCheckI18nBlock, select: typeCheckI18nBlock },
  clientGenerator: { plural: generateI18nBlock, select: generateI18nBlock },
  serverGenerator: { plural: generateServerI18nBlock, select: generateServerI18nBlock },
  usage: { plural: 'interactive', select: 'interactive' },
  runtimeImports: { client: [PLURAL_CATEGORY_IMPORT], server: [PLURAL_CATEGORY_IMPORT] },
  editor: {
    hover: hoverI18nBlock,
    definition: defineI18nBlock,
    semanticTokens: colorI18nBlock,
    element: { hover: hoverI18nElement, definition: defineI18nElement, semanticTokens: colorI18nElement },
    attributes: completeI18nAttributes,
    diagnostics: diagnoseI18n,
    keywords: [
      { keyword: 'plural', context: 'content', detail: 'A message with a form for each number', insert: 'plural (${1:count}) {\n\t@one { $2 }\n\t@other { $3 }\n}' },
      { keyword: 'select', context: 'content', detail: 'A message with a form for each key', insert: 'select (${1:value}) {\n\t@case (\'${2:key}\') { $3 }\n\t@other { $4 }\n}' },
      { keyword: 'zero', context: { inside: 'plural' }, detail: 'The form of the category zero of the locale', insert: 'zero { $1 }' },
      { keyword: 'one', context: { inside: 'plural' }, detail: 'The form of the category one of the locale', insert: 'one { $1 }' },
      { keyword: 'two', context: { inside: 'plural' }, detail: 'The form of the category two of the locale', insert: 'two { $1 }' },
      { keyword: 'few', context: { inside: 'plural' }, detail: 'The form of the category few of the locale', insert: 'few { $1 }' },
      { keyword: 'many', context: { inside: 'plural' }, detail: 'The form of the category many of the locale', insert: 'many { $1 }' },
      { keyword: 'other', context: { inside: ['plural', 'select'] }, detail: 'The form of any other value', insert: 'other { $1 }' }
    ]
  }
});
