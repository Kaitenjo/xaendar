import { CSP_NONCE } from '../../../tools/ssr/hydration/hydration.snippets';
import { ENTRY_SERVER, RENDER_INPUTS } from '../../../tools/ssr/overview/overview.snippets';
import { STREAM_COMPONENT, STREAM_ENTRY } from '../../../tools/ssr/streaming/streaming.snippets';
import { TRANSFER_STATE_ENTRY } from '../../../tools/ssr/transfer-state/transfer-state.snippets';
import type { ApiPackage } from '../api.data';
import { RENDER_PAGE, SERVER_PAGE } from './ssr.snippets';

/**
 * The symbols of `@xaendar/ssr`.
 */
export const SSR_API: ApiPackage = {
  name: '@xaendar/ssr',
  symbols: [
    {
      name: 'renderPage',
      kind: 'function',
      signature: 'function renderPage<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<RenderedPage>',
      members: [
        {
          name: 'component',
          group: 'parameters',
          signature: 'component: Constructor<Component>'
        },
        {
          name: 'inputs',
          group: 'parameters',
          signature: 'inputs?: RenderInputs<Component>'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: RenderOptions'
        }
      ],
      usage: [
        { key: 'entry', snippets: [RENDER_PAGE] }
      ],
      guides: ['tools/ssr/overview', 'tools/ssr/deployment']
    },
    {
      name: 'renderToStream',
      kind: 'function',
      signature: 'function renderToStream<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<RenderedPage>',
      members: [
        {
          name: 'component',
          group: 'parameters',
          signature: 'component: Constructor<Component>'
        },
        {
          name: 'inputs',
          group: 'parameters',
          signature: 'inputs?: RenderInputs<Component>'
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: RenderOptions'
        }
      ],
      usage: [
        { key: 'entry', snippets: [STREAM_ENTRY] },
        { key: 'resource', snippets: [STREAM_COMPONENT, 'tools/ssr-stream-template.html'] },
        { key: 'output', snippets: ['tools/ssr-stream-output.html'] }
      ],
      guides: ['tools/ssr/streaming', 'templates/await']
    },
    {
      name: 'renderToString',
      kind: 'function',
      signature: 'function renderToString<Component extends CustomElement>(component: Constructor<Component>, inputs?: RenderInputs<Component>, options?: RenderOptions): Promise<string>',
      members: [
        {
          name: 'component',
          group: 'parameters',
          signature: 'component: Constructor<Component>'
        },
        {
          name: 'inputs',
          group: 'parameters',
          signature: 'inputs?: RenderInputs<Component>',
          snippets: [RENDER_INPUTS]
        },
        {
          name: 'options',
          group: 'parameters',
          signature: 'options?: RenderOptions',
          snippets: [TRANSFER_STATE_ENTRY]
        }
      ],
      usage: [
        { key: 'entry', snippets: [ENTRY_SERVER] },
        { key: 'output', snippets: ['tools/ssr-output.html'] },
        { key: 'errors' }
      ],
      guides: ['tools/ssr/overview', 'tools/ssr/transfer-state', 'tools/ssr/hydration', 'components/lifecycle', 'components/security']
    },
    {
      name: 'RenderInputs',
      kind: 'type',
      signature: [
        'type RenderInputs<Component> = {',
        '  [Name in /* the inputs of Component */]?: /* the value of the input */',
        '};'
      ].join('\n'),
      usage: [
        { key: 'typing', snippets: [RENDER_INPUTS] }
      ],
      guides: ['tools/ssr/overview', 'tools/ssr/transfer-state']
    },
    {
      name: 'RenderOptions',
      kind: 'type',
      signature: 'type RenderOptions = {\n  readonly url?: string;\n  readonly base?: string;\n  readonly request?: Request;\n  readonly locale?: string;\n  readonly state?: Readonly<Record<string, unknown>>;\n  readonly nonce?: string;\n  readonly signal?: AbortSignal;\n};',
      members: [
        {
          name: 'url',
          group: 'properties',
          signature: 'readonly url?: string',
          snippets: [RENDER_PAGE]
        },
        {
          name: 'base',
          group: 'properties',
          signature: 'readonly base?: string'
        },
        {
          name: 'request',
          group: 'properties',
          signature: 'readonly request?: Request'
        },
        {
          name: 'locale',
          group: 'properties',
          signature: 'readonly locale?: string'
        },
        {
          name: 'state',
          group: 'properties',
          signature: 'readonly state?: Readonly<Record<string, unknown>>',
          snippets: [TRANSFER_STATE_ENTRY]
        },
        {
          name: 'nonce',
          group: 'properties',
          signature: 'readonly nonce?: string',
          snippets: [CSP_NONCE]
        },
        {
          name: 'signal',
          group: 'properties',
          signature: 'readonly signal?: AbortSignal',
          snippets: [ENTRY_SERVER]
        }
      ],
      guides: ['tools/ssr/transfer-state', 'tools/ssr/hydration']
    },
    {
      name: 'ServerPage',
      kind: 'type',
      signature: `type ServerPage = {
  readonly url: string | undefined;
  readonly base: string;
  readonly signal: AbortSignal | undefined;
  readonly request?: Request;
  headers?: Record<string, string | string[]>;
  sent?: boolean;
  beforeSend?: () => void;
  status?: number;
  location?: string;
  title?: string;
  lang?: string;
  dir?: string;
  links?: readonly PageLink[];
  meta?: readonly PageMeta[];
  jsonLd?: readonly unknown[];
  readonly state: Record<string, unknown>;
}`,
      members: [
        { name: 'url', group: 'properties', signature: 'readonly url: string | undefined' },
        { name: 'base', group: 'properties', signature: 'readonly base: string' },
        { name: 'signal', group: 'properties', signature: 'readonly signal: AbortSignal | undefined' },
        { name: 'request', group: 'properties', signature: 'readonly request?: Request' },
        { name: 'headers', group: 'properties', signature: 'headers?: Record<string, string | string[]>' },
        { name: 'sent', group: 'properties', signature: 'sent?: boolean' },
        { name: 'beforeSend', group: 'properties', signature: 'beforeSend?: () => void' },
        { name: 'status', group: 'properties', signature: 'status?: number' },
        { name: 'location', group: 'properties', signature: 'location?: string' },
        { name: 'title', group: 'properties', signature: 'title?: string' },
        { name: 'lang', group: 'properties', signature: 'lang?: string' },
        { name: 'dir', group: 'properties', signature: 'dir?: string' },
        { name: 'links', group: 'properties', signature: 'links?: readonly PageLink[]' },
        { name: 'meta', group: 'properties', signature: 'meta?: readonly PageMeta[]' },
        { name: 'jsonLd', group: 'properties', signature: 'jsonLd?: readonly unknown[]' },
        { name: 'state', group: 'properties', signature: 'readonly state: Record<string, unknown>' }
      ],
      usage: [
        { key: 'reading', snippets: [SERVER_PAGE] }
      ],
      guides: ['tools/ssr/overview']
    }
  ]
};
