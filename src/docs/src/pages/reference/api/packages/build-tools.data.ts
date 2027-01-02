import { INSTALLATION_VITE_CONFIG } from '../../../installation/installation.snippets';
import { CSS_MINIFY } from '../../../tools/build/build.snippets';
import { SSR_VITE_CONFIG } from '../../../tools/ssr/deployment/deployment.snippets';
import type { ApiPackage } from '../api.data';
import { BUILD_TOOLS_VITE_CONFIG, COMPILER_EXTENSIONS_CONFIG } from './build-tools.snippets';

/**
 * The symbols of `@xaendar/build-tools`.
 */
export const BUILD_TOOLS_API: ApiPackage = {
  name: '@xaendar/build-tools',
  symbols: [
    {
      name: 'xaendarPlugin',
      kind: 'function',
      signature: 'function xaendarPlugin(options?: XaendarPluginOptions): Plugin[]',
      members: [
        {
          name: 'customElements',
          group: 'options',
          signature: 'customElements?: readonly string[]',
          snippets: [BUILD_TOOLS_VITE_CONFIG, 'components/not-imported-error.txt', 'api/build-tools/imported-and-declared-error.txt']
        },
        {
          name: 'strictEvents',
          group: 'options',
          signature: 'strictEvents?: boolean',
          snippets: ['components/native-element-event-warning.txt', 'components/strict-events-config.json']
        },
        {
          name: 'security',
          group: 'options',
          signature: 'security?: { readonly urls?: \'off\' | \'warn\' | \'remove\'; readonly resourceUrls?: \'off\' | \'warn\' | \'remove\'; readonly trustedOrigins?: readonly string[]; readonly rejectUnsafeBindings?: boolean }',
          snippets: ['templates/security-config.json', 'templates/unsafe-binding-error.txt', 'templates/unsafe-url-warning.txt', 'templates/untrusted-resource-warning.txt']
        },
        {
          name: 'compilerExtensions',
          group: 'options',
          signature: 'compilerExtensions?: readonly string[]',
          snippets: [COMPILER_EXTENSIONS_CONFIG]
        },
        {
          name: 'i18n',
          group: 'options',
          signature: 'i18n?: I18nBuildOptions | I18nRuntimeOptions'
        },
        {
          name: 'styles',
          group: 'options',
          signature: 'styles?: readonly string[]',
          snippets: ['components/project-styles.json']
        },
        {
          name: 'ssr',
          group: 'options',
          signature: 'ssr?: { readonly entry: string; readonly staticComponents?: boolean; readonly origin?: string }',
          snippets: [SSR_VITE_CONFIG, 'tools/ssr-xaendar.json', 'tools/ssr-static-components.json']
        },
        {
          name: 'staticReport',
          group: 'options',
          signature: 'staticReport?: boolean',
          snippets: ['tools/ssr-static-report.txt']
        },
        {
          name: 'devtools',
          group: 'options',
          signature: 'devtools?: boolean',
          snippets: ['tools/devtools-off.json']
        },
        {
          name: 'libraries',
          group: 'options',
          signature: 'libraries?: readonly { readonly name: string; readonly root: string; readonly entry?: string; readonly entries?: Readonly<Record<string, string>>; readonly ssr?: boolean; readonly customElements?: readonly string[]; readonly wrappers?: readonly (\'angular\' | \'vue\')[]; readonly tokens?: readonly string[]; readonly strictEvents?: boolean }[]',
          snippets: ['api/build-tools/library-entries.json']
        }
      ],
      usage: [
        { key: 'configuration', snippets: [INSTALLATION_VITE_CONFIG, 'api/build-tools/plugin-order-error.txt'] },
        { key: 'cli', snippets: ['api/build-tools/xaendar.json'] },
        { key: 'errors', snippets: ['tools/plugin-errors.txt'] },
        { key: 'styles', snippets: [CSS_MINIFY, 'components/scss-error.txt'] }
      ],
      guides: ['tools/build', 'installation', 'tools/cli', 'tools/devtools', 'components/registration', 'tools/ssr/deployment', 'tools/compiler-extensions']
    },
    {
      name: 'XaendarPluginOptions',
      kind: 'type',
      signature: [
        'type XaendarPluginOptions = {',
        '  readonly customElements?: readonly string[];',
        '  readonly strictEvents?: boolean;',
        '  readonly security?: {',
        '    readonly urls?: \'off\' | \'warn\' | \'remove\';',
        '    readonly resourceUrls?: \'off\' | \'warn\' | \'remove\';',
        '    readonly trustedOrigins?: readonly string[];',
        '    readonly rejectUnsafeBindings?: boolean;',
        '  };',
        '  readonly compilerExtensions?: readonly string[];',
        '  readonly i18n?: I18nBuildOptions | I18nRuntimeOptions;',
        '  readonly styles?: readonly string[];',
        '  readonly ssr?: {',
        '    readonly entry: string;',
        '    readonly staticComponents?: boolean;',
        '    readonly origin?: string;',
        '  };',
        '  readonly staticReport?: boolean;',
        '  readonly devtools?: boolean;',
        '  readonly libraries?: readonly {',
        '    readonly name: string;',
        '    readonly root: string;',
        '    readonly entry?: string;',
        '    readonly entries?: Readonly<Record<string, string>>;',
        '    readonly ssr?: boolean;',
        '    readonly customElements?: readonly string[];',
        '    readonly wrappers?: readonly (\'angular\' | \'vue\')[];',
        '    readonly tokens?: readonly string[];',
        '    readonly strictEvents?: boolean;',
        '  }[];',
        '};'
      ].join('\n'),
      members: [
        {
          name: 'customElements',
          group: 'options',
          signature: 'readonly customElements?: readonly string[]'
        },
        {
          name: 'strictEvents',
          group: 'options',
          signature: 'readonly strictEvents?: boolean'
        },
        {
          name: 'security',
          group: 'options',
          signature: 'readonly security?: { readonly urls?: \'off\' | \'warn\' | \'remove\'; readonly resourceUrls?: \'off\' | \'warn\' | \'remove\'; readonly trustedOrigins?: readonly string[]; readonly rejectUnsafeBindings?: boolean }'
        },
        {
          name: 'compilerExtensions',
          group: 'options',
          signature: 'readonly compilerExtensions?: readonly string[]'
        },
        {
          name: 'i18n',
          group: 'options',
          signature: 'readonly i18n?: I18nBuildOptions | I18nRuntimeOptions'
        },
        {
          name: 'styles',
          group: 'options',
          signature: 'readonly styles?: readonly string[]'
        },
        {
          name: 'ssr',
          group: 'options',
          signature: 'readonly ssr?: { readonly entry: string; readonly staticComponents?: boolean; readonly origin?: string }'
        },
        {
          name: 'staticReport',
          group: 'options',
          signature: 'readonly staticReport?: boolean'
        },
        {
          name: 'devtools',
          group: 'options',
          signature: 'readonly devtools?: boolean'
        },
        {
          name: 'libraries',
          group: 'options',
          signature: 'readonly libraries?: readonly { readonly name: string; readonly root: string; readonly entry?: string; readonly entries?: Readonly<Record<string, string>>; readonly ssr?: boolean; readonly customElements?: readonly string[]; readonly wrappers?: readonly (\'angular\' | \'vue\')[]; readonly tokens?: readonly string[]; readonly strictEvents?: boolean }[]'
        }
      ],
      guides: ['tools/build', 'tools/devtools', 'components/registration', 'tools/ssr/static-components', 'tools/compiler-extensions']
    },
    {
      name: 'I18nBuildOptions',
      kind: 'type',
      signature: [
        'type I18nBuildOptions = {',
        '  readonly mode?: undefined;',
        '  readonly locale: string;',
        '  readonly catalog?: Readonly<Record<string, string>> | (() => Readonly<Record<string, string>>);',
        '  readonly files?: readonly string[];',
        '  readonly missing?: \'error\' | \'warning\' | \'ignore\';',
        '  readonly pseudo?: boolean;',
        '};'
      ].join('\n'),
      members: [
        {
          name: 'locale',
          group: 'options',
          signature: 'readonly locale: string'
        },
        {
          name: 'catalog',
          group: 'options',
          signature: 'readonly catalog?: Readonly<Record<string, string>> | (() => Readonly<Record<string, string>>)'
        },
        {
          name: 'files',
          group: 'options',
          signature: 'readonly files?: readonly string[]'
        },
        {
          name: 'missing',
          group: 'options',
          signature: 'readonly missing?: \'error\' | \'warning\' | \'ignore\''
        },
        {
          name: 'pseudo',
          group: 'options',
          signature: 'readonly pseudo?: boolean'
        }
      ],
      guides: ['tools/internationalization', 'tools/compiler-extensions']
    },
    {
      name: 'I18nRuntimeOptions',
      kind: 'type',
      signature: `type I18nRuntimeOptions = {
  readonly mode: 'runtime';
  readonly sourceLocale: string;
  readonly catalogs?: I18nRuntimeCatalogs | (() => I18nRuntimeCatalogs);
  readonly files?: Readonly<Record<string, readonly string[]>>;
  readonly url?: 'prefix' | 'none';
  readonly missing?: 'error' | 'warning' | 'ignore';
  readonly pseudo?: boolean;
};`,
      members: [
        { name: 'mode', group: 'options', signature: 'readonly mode: \'runtime\'' },
        { name: 'sourceLocale', group: 'options', signature: 'readonly sourceLocale: string' },
        { name: 'catalogs', group: 'options', signature: 'readonly catalogs?: I18nRuntimeCatalogs | (() => I18nRuntimeCatalogs)' },
        { name: 'files', group: 'options', signature: 'readonly files?: Readonly<Record<string, readonly string[]>>' },
        { name: 'url', group: 'options', signature: 'readonly url?: \'prefix\' | \'none\'' },
        { name: 'missing', group: 'options', signature: 'readonly missing?: \'error\' | \'warning\' | \'ignore\'' },
        { name: 'pseudo', group: 'options', signature: 'readonly pseudo?: boolean' }
      ],
      guides: ['tools/internationalization']
    },
    {
      name: 'I18nRuntimeCatalogs',
      kind: 'type',
      signature: 'type I18nRuntimeCatalogs = Readonly<Record<string, Readonly<Record<string, string>>>>',
      guides: ['tools/internationalization']
    },
    {
      name: 'XaendarPluginError',
      kind: 'class',
      signature: `class XaendarPluginError extends Error {
  constructor(message: string, options?: ErrorOptions);
}`,
      guides: ['tools/build']
    },
    {
      name: 'buildLibrary',
      kind: 'function',
      signature: [
        'function buildLibrary(options: {',
        '  readonly name: string;',
        '  readonly root: string;',
        '  readonly entry?: string;',
        '  readonly entries?: Readonly<Record<string, string>>;',
        '  readonly outDir: string;',
        '  readonly ssr?: boolean;',
        '  readonly customElements?: readonly string[];',
        '  readonly compilerExtensions?: readonly string[];',
        '  readonly strictEvents?: boolean;',
        '  readonly wrappers?: readonly (\'angular\' | \'vue\')[];',
        '  readonly tokens?: readonly string[];',
        '  readonly plugins?: readonly PluginOption[];',
        '  readonly xaendarVersion: string;',
        '  readonly dependencies?: Readonly<Record<string, string>>;',
        '}): Promise<void>'
      ].join('\n'),
      members: [
        {
          name: 'name',
          group: 'options',
          signature: 'readonly name: string'
        },
        {
          name: 'root',
          group: 'options',
          signature: 'readonly root: string'
        },
        {
          name: 'entry',
          group: 'options',
          signature: 'readonly entry?: string'
        },
        {
          name: 'entries',
          group: 'options',
          signature: 'readonly entries?: Readonly<Record<string, string>>'
        },
        {
          name: 'outDir',
          group: 'options',
          signature: 'readonly outDir: string'
        },
        {
          name: 'ssr',
          group: 'options',
          signature: 'readonly ssr?: boolean'
        },
        {
          name: 'customElements',
          group: 'options',
          signature: 'readonly customElements?: readonly string[]'
        },
        {
          name: 'compilerExtensions',
          group: 'options',
          signature: 'readonly compilerExtensions?: readonly string[]'
        },
        {
          name: 'strictEvents',
          group: 'options',
          signature: 'readonly strictEvents?: boolean'
        },
        {
          name: 'wrappers',
          group: 'options',
          signature: 'readonly wrappers?: readonly (\'angular\' | \'vue\')[]'
        },
        {
          name: 'tokens',
          group: 'options',
          signature: 'readonly tokens?: readonly string[]'
        },
        {
          name: 'plugins',
          group: 'options',
          signature: 'readonly plugins?: readonly PluginOption[]'
        },
        {
          name: 'xaendarVersion',
          group: 'options',
          signature: 'readonly xaendarVersion: string'
        },
        {
          name: 'dependencies',
          group: 'options',
          signature: 'readonly dependencies?: Readonly<Record<string, string>>'
        }
      ],
      usage: [
        { key: 'package', snippets: ['api/build-tools/library-package.txt'] },
        { key: 'entries', snippets: ['api/build-tools/library-entries.json'] }
      ],
      guides: ['tools/build', 'tools/cli', 'tools/integrations']
    },
    {
      name: 'createComponentDescriber',
      kind: 'function',
      signature: 'function createComponentDescriber(options?: ComponentDescriberOptions): () => Promise<Record<string, ComponentDescription>>',
      guides: ['tools/storybook']
    },
    {
      name: 'ComponentDescriberOptions',
      kind: 'type',
      signature: [
        'type ComponentDescriberOptions = Pick<XaendarPluginOptions, \'compilerExtensions\' | \'libraries\'> & {',
        '  dir?: string;',
        '};'
      ].join('\n'),
      members: [
        {
          name: 'dir',
          group: 'options',
          signature: 'dir?: string'
        },
        {
          name: 'libraries',
          group: 'options',
          signature: 'libraries?: XaendarPluginOptions[\'libraries\']'
        },
        {
          name: 'compilerExtensions',
          group: 'options',
          signature: 'compilerExtensions?: readonly string[]'
        }
      ]
    },
    {
      name: 'ComponentDescription',
      kind: 'type',
      signature: [
        'type ComponentDescription = Pick<CustomElementsManifestDeclaration, \'name\' | \'description\' | \'deprecated\' | \'events\' | \'slots\' | \'cssParts\' | \'cssProperties\'> & {',
        '  inputs: ComponentInputDescription[];',
        '  methods: CustomElementsManifestMethod[];',
        '};'
      ].join('\n'),
      members: [
        {
          name: 'inputs',
          group: 'properties',
          signature: 'inputs: ComponentInputDescription[]'
        },
        {
          name: 'methods',
          group: 'properties',
          signature: 'methods: CustomElementsManifestMethod[]'
        }
      ]
    },
    {
      name: 'ComponentInputDescription',
      kind: 'type',
      signature: [
        'type ComponentInputDescription = CustomElementsManifestDocumented & {',
        '  type?: string;',
        '  kind: \'array\' | \'boolean\' | \'date\' | \'enum\' | \'function\' | \'number\' | \'object\' | \'string\';',
        '  texts?: TextPlaces;',
        '  options?: Array<boolean | number | string>;',
        '  default?: string;',
        '  required?: true;',
        '  model?: string;',
        '};'
      ].join('\n'),
      members: [
        {
          name: 'type',
          group: 'properties',
          signature: 'type?: string'
        },
        {
          name: 'kind',
          group: 'properties',
          signature: 'kind: \'array\' | \'boolean\' | \'date\' | \'enum\' | \'function\' | \'number\' | \'object\' | \'string\''
        },
        {
          name: 'texts',
          group: 'properties',
          signature: 'texts?: TextPlaces'
        },
        {
          name: 'options',
          group: 'properties',
          signature: 'options?: Array<boolean | number | string>'
        },
        {
          name: 'default',
          group: 'properties',
          signature: 'default?: string'
        },
        {
          name: 'required',
          group: 'properties',
          signature: 'required?: true'
        },
        {
          name: 'model',
          group: 'properties',
          signature: 'model?: string'
        }
      ]
    },
    {
      name: 'TextPlaces',
      kind: 'type',
      signature: 'type TextPlaces = \'string\' | [TextPlaces] | { [member: string]: TextPlaces };'
    }
  ]
};
