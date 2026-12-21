import { isStringLiteral, isNoSubstitutionTemplateLiteral } from 'typescript';
import { defineExtension, EXTENSION_API_VERSION } from '../../extension-api';
import { FAKE_EXTENSION_NAME } from './fake-extension-name.constant';
import { generateBang } from './states/generate-bang.state';
import { generateServerBang } from './states/generate-server-bang.state';
import { generateServerShout } from './states/generate-server-shout.state';
import { generateShout } from './states/generate-shout.state';
import { lexBang } from './states/lex-bang.state';
import { parseBang } from './states/parse-bang.state';
import { typeCheckBang } from './states/type-check-bang.state';
import { typeCheckShout } from './states/type-check-shout.state';

/**
 * A small extension the specs of the compiler packages register, to prove the registry and the open tables with a
 * construct of their own (it is no feature of Xaendar):
 *
 * - `@shout (text) { … } @other { … }` renders its content with the text in capitals as `loud`, or its `@other` when the
 *   text is empty: a block the generic lexer and parser read, with a variable in its scope;
 * - `@bang 3;` renders three marks: a construct the lexer state of the extension reads, which its parser function parses.
 *
 * The code it generates calls the helpers `_shout` and `_shoutBang` (browser) and `_shoutUpper` (server), which no module
 * implements: the specs read the code.
 *
 * @example
 * compileWith([fakeExtension], '@shout (name()) { <b>{loud}</b> } @other { nobody }');
 */
export const fakeExtension = defineExtension({
  name: FAKE_EXTENSION_NAME,
  apiVersion: EXTENSION_API_VERSION,
  lexer: {
    blocks: [
      { keyword: 'shout', parameters: 'required', branches: [{ keyword: 'other' }] },
      { keyword: 'bang', state: 'bang' }
    ],
    states: { bang: lexBang }
  },
  parser: { bang: parseBang },
  typeCheck: { shout: typeCheckShout, bang: typeCheckBang },
  clientGenerator: { shout: generateShout, bang: generateBang },
  serverGenerator: { shout: generateServerShout, bang: generateServerBang },
  walk: {
    // The content of the block reads the text as `loud`, which its `@other` cannot
    shout: node => ({
      expressions: node.parameters.map(({ expression, span }) => ({ expression, span })),
      scopes: [
        { nodes: node.children, variables: [{ name: 'loud', role: 'the text of the @shout' }] },
        ...node.branches.map(({ children }) => ({ nodes: children }))
      ]
    }),
    bang: () => ({ expressions: [], scopes: [] })
  },
  usage: {
    // A text written in the template is rendered by no effect: the block needs the browser only when it reads the component
    shout: ({ parameters }) => parameters.every(({ expression }) => isStringLiteral(expression) || isNoSubstitutionTemplateLiteral(expression)) ? 'static' : 'interactive',
    bang: 'static'
  },
  runtimeImports: {
    client: [{ module: '@acme/fake/runtime', names: ['_shout', '_shoutBang'] }],
    server: [{ module: '@acme/fake/server', names: ['_shoutUpper'] }]
  },
  editor: {
    keywords: [
      { keyword: 'shout', context: 'content', detail: 'Renders its content with a text in capitals', insert: 'shout (${1:text}) {\n  $0\n}' },
      { keyword: 'other', context: { after: 'shout' }, detail: 'Renders when the text of the @shout is empty' }
    ]
  }
});
