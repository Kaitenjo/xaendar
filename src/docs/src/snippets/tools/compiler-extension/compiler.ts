import { defineExtension, EXTENSION_API_VERSION } from '@xaendar/compiler/extension';
import { generateBang, generateServerBang, lexBang, parseBang, typeCheckBang } from './bang';
import { generateShout } from './shout-client';
import { generateServerShout } from './shout-server';
import { typeCheckShout } from './shout-type-check';

export default defineExtension({
  name: '@acme/shout',
  apiVersion: EXTENSION_API_VERSION,
  lexer: {
    blocks: [
      // A block the generic lexer and parser read: parameters, a content, and the branches that may follow it
      { keyword: 'shout', parameters: 'required', branches: [{ keyword: 'other' }] },
      // A block with a syntax of its own: its keyword enters the lexer state `bang`
      { keyword: 'bang', state: 'bang' }
    ],
    states: { bang: lexBang }
  },
  // A block the generic parser reads needs no parser function
  parser: { bang: parseBang },
  typeCheck: { shout: typeCheckShout, bang: typeCheckBang },
  clientGenerator: { shout: generateShout, bang: generateBang },
  serverGenerator: { shout: generateServerShout, bang: generateServerBang },
  walk: {
    // The expressions it evaluates, and the scopes it opens: the content reads the text as `loud`, which its `@other` cannot
    shout: node => ({
      expressions: node.parameters.map(({ expression, span }) => ({ expression, span })),
      scopes: [
        { nodes: node.children, variables: [{ name: 'loud', role: 'the text of the @shout' }] },
        ...node.branches.map(({ children }) => ({ nodes: children }))
      ]
    }),
    bang: () => ({ expressions: [], scopes: [] })
  },
  runtimeImports: {
    client: [{ module: '@acme/shout/runtime', names: ['_shout', '_shoutBang'] }],
    server: [{ module: '@acme/shout/server', names: ['_shoutUpper'] }]
  },
  editor: {
    keywords: [
      { keyword: 'shout', context: 'content', detail: 'Renders its content with a text in capitals', insert: 'shout (${1:text}) {\n  $0\n}' },
      { keyword: 'other', context: { after: 'shout' }, detail: 'Renders when the text of the @shout is empty' },
      { keyword: 'bang', context: 'content', detail: 'Writes some exclamation marks', insert: 'bang ${1:3};' }
    ],
    hover: (node, { offset }) => {
      const keyword = `@${node.kind}`;
      const end = node.span.start + keyword.length;
      return offset < end ? { contents: `**${keyword}**: ${node.kind === 'shout' ? 'renders its content with the text in capitals as `loud`' : 'writes the marks'}`, span: { start: node.span.start, end } } : undefined;
    },
    semanticTokens: node => node.kind === 'bang' ? [{ span: { start: node.span.start, end: node.span.start + '@bang'.length }, type: 'function' }] : undefined
  }
});
