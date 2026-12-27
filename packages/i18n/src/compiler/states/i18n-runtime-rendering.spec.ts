// @vitest-environment happy-dom
/*
  A build holding every locale: the templates and the modules the extension compiles with `mode: 'runtime'`, with the
  catalogs `compileCatalog` writes, rendered in the browser, on the server and hydrated.
*/
import type { ContextCache } from '@xaendar/compiler';
import type { I18nRuntimeModeOptions } from '../types/i18n-runtime-mode-options.type';
import * as typescript from 'typescript';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

await vi.hoisted(async () => {
  const { loadSignals } = await import('@xaendar/signals');
  const { loadServerDom } = await import('@xaendar/ssr/dom');
  // The symbol the decorators of `<text-badge>` keep their metadata under, which Node does not have
  Object.defineProperty(Symbol, 'metadata', { configurable: true, value: Symbol.for('Symbol.metadata') });
  loadSignals();
  // Keeps the HTMLElement and the customElements of happy-dom, which the browser side needs
  loadServerDom();
});

const core = await import('@xaendar/core');
const ssr = await import('@xaendar/ssr');
const i18n = await import('@xaendar/i18n');
const { signal } = await import('@xaendar/reactivity');
const { compile, createRegistry } = await import('@xaendar/compiler');
const { compileServer } = await import('@xaendar/ssr-compiler');
const { hydrateFixture } = await import('@xaendar/ssr/testing');
const { compileCatalog, i18nExtension } = await import('../index');
const { transformI18nModule } = await import('./transform-i18n-module.state');
const { CustomElement } = core;

const helpers: Record<string, unknown> = Object.assign({}, core, ssr, i18n);
const extensions = createRegistry([i18nExtension]);
const extensionOptions = { '@xaendar/i18n': { mode: 'runtime', sourceLocale: 'en' } };

/**
 * The only component the templates import, `<text-badge>`: its input `label` is written by its attribute.
 */
const badge = { type: 'component', selector: 'text-badge', properties: new Map([['label', { name: 'label', type: 'string', required: false, exposed: false, attribute: 'label' }]]) };
const cache = { getOrInsert: () => Promise.resolve(badge), getImport: () => Promise.resolve(badge), set: () => undefined } as unknown as ContextCache;

/**
 * Evaluates the code of a template, the imports of the runtime helpers given as parameters.
 */
function evaluate<Render>(code: string): Render {
  const body = `${code.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn render;`;
  return new Function(...Object.keys(helpers), body)(...Object.values(helpers));
}

/**
 * Compiles a module of the application with the extension, and gives what it calls `result`.
 */
function evaluateModule<Result>(code: string): Result {
  const { code: compiled } = transformI18nModule({ code: `import { msg } from '@xaendar/i18n';\n${code}`, fileName: 'a.ts' }, { options: extensionOptions['@xaendar/i18n'], typescript, report: () => undefined })!;
  return new Function(...Object.keys(helpers), `${compiled.split('\n').filter(line => !line.startsWith('import ')).join('\n')}\nreturn result;`)(...Object.values(helpers));
}

/**
 * `<text-badge>`, whose input `label` is written by its attribute: its source, since the specs have no decorators.
 */
const BADGE = "@WebComponent({ selector: 'text-badge', templateUrl: './text-badge.html' })\nclass Badge extends CustomElement {\n  @Attribute()\n  @Property('')\n  accessor label;\n}";

/**
 * Declares `<text-badge>`, defined by its decorator.
 */
async function registerBadge(): Promise<void> {
  const { outputText } = typescript.transpileModule(BADGE, { compilerOptions: { target: typescript.ScriptTarget.ES2022, module: typescript.ModuleKind.ESNext } });
  await render(new Function(...Object.keys(helpers), `${outputText}\nreturn Badge;`)(...Object.values(helpers)), '<i>{ label() }</i>');
}

class Page extends CustomElement {
  public count = signal(1);
  public reads = 0;

  public read(): number {
    this.reads++;
    return this.count();
  }
}

/**
 * Gives a class what renders its template on each side, the extension given some options besides the ones of every spec.
 */
async function render(Class: typeof CustomElement, template: string, i18nOptions: Partial<I18nRuntimeModeOptions> = {}): Promise<void> {
  const options = { templateDir: '/', signals: ['count', 'label'], cache, extensions, extensionOptions: { '@xaendar/i18n': { ...extensionOptions['@xaendar/i18n'], ...i18nOptions } } };
  ssr._defineServerRender(Class, evaluate(await compileServer(template, options)));
  core._defineRender(Class, evaluate(String(await compile(template, options))));
}

/**
 * Defines a page rendering a template.
 */
async function register(name: string, template: string, i18nOptions?: Partial<I18nRuntimeModeOptions>): Promise<typeof Page> {
  const Class = class extends Page { };
  await render(Class, template, i18nOptions);
  customElements.define(name, Class);
  return Class;
}

const catalogs = {
  sourceLocale: 'en',
  locales: {
    it: () => Promise.resolve({ default: compileCatalog({ hint: 'Benvenuto', label: 'Etichetta', hello: 'Ciao, {name}!', title: '{name}: carrello' }) }),
    ar: () => Promise.resolve({ default: compileCatalog({ hint: 'أهلا' }) })
  }
};
const flush = () => new Promise<void>(resolve => setTimeout(resolve));

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('lang');
  document.documentElement.removeAttribute('dir');
  vi.restoreAllMocks();
});

describe('a template of a build holding every locale', () => {
  const template = '@import { Badge } from \'./text-badge\';<h1 i18n.title="@@hint" title="Welcome">{ read() }</h1><text-badge i18n.label="@@label" label="Label"></text-badge>';

  beforeAll(registerBadge);

  it('changes the texts in place when the locale does, only the bindings of the messages run again', async () => {
    await i18n.startI18n(catalogs, { locale: 'en' });
    await register('locale-page', template);
    const element = document.createElement('locale-page') as Page;
    document.body.append(element);
    const heading = element.shadowRoot!.querySelector('h1')!;
    const badge = element.shadowRoot!.querySelector('text-badge') as unknown as { label: () => string } & Element;
    const text = badge.shadowRoot!.querySelector('i')!;

    expect([heading.title, badge.getAttribute('label'), badge.label(), text.textContent]).toEqual(['Welcome', 'Label', 'Label', 'Label']);
    expect(element.reads).toBe(1);

    await i18n.setLocale('it');
    await flush();
    expect([heading.title, badge.getAttribute('label'), badge.label(), text.textContent]).toEqual(['Benvenuto', 'Etichetta', 'Etichetta', 'Etichetta']);
    expect(document.documentElement.lang).toBe('it');

    // A message without translation shows the text of the template
    await i18n.setLocale('ar');
    await flush();
    expect([heading.title, badge.label()]).toEqual(['أهلا', 'Label']);
    expect([document.documentElement.lang, document.documentElement.dir]).toEqual(['ar', 'rtl']);

    expect(element.shadowRoot!.querySelector('h1')).toBe(heading);
    expect(element.shadowRoot!.querySelector('text-badge')).toBe(badge);
    expect(badge.shadowRoot!.querySelector('i')).toBe(text);
    expect(element.reads).toBe(1);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('hydrates the page the server rendered in the locale of the request, adopting its nodes, then follows the locale', async () => {
    await i18n.startI18n(catalogs, { locale: 'it' });
    const Class = await register('hydrated-page', template);
    // The server renders the page in its own locale, the browser starts in the one of the page
    const { element, serverHtml: html, report } = await hydrateFixture(Class, undefined, { locale: 'it' });
    const heading = element.shadowRoot!.querySelector('h1')!;

    expect(html).toContain('<h1 title="Benvenuto">');
    expect(html).toContain('label="Etichetta"');
    expect(report).toEqual({ mismatches: [], errors: [] });
    expect(heading.title).toBe('Benvenuto');

    await i18n.setLocale('en');
    await flush();
    expect(element.shadowRoot!.querySelector('h1')).toBe(heading);
    expect(heading.title).toBe('Welcome');
    expect((element.shadowRoot!.querySelector('text-badge') as unknown as { label: () => string } & Element).label()).toBe('Label');
  });

  it('loads a resource from the origin the template writes, which the application trusts nowhere, once the catalogs are checked', async () => {
    const translations = { it: { video: 'https://player.example/it' } };
    const video = '<embed i18n.src="@@video" src="https://player.example/en" />';
    const started = { sourceLocale: 'en', locales: { it: () => Promise.resolve({ default: compileCatalog(translations.it) }) } };
    await i18n.startI18n(started, { locale: 'it' });
    const { element, serverHtml, report } = await hydrateFixture(await register('video-page', video, { catalogs: translations }), undefined, { locale: 'it' });
    const embed = element.shadowRoot!.querySelector('embed')!;

    expect(serverHtml).toContain('<embed src="https://player.example/it">');
    expect(report).toEqual({ mismatches: [], errors: [] });
    expect(embed.getAttribute('src')).toBe('https://player.example/it');

    await i18n.setLocale('en');
    await flush();
    expect(embed.getAttribute('src')).toBe('https://player.example/en');

    // Catalogs the build does not know are checked by the page
    const unknown = await register('unknown-video-page', video);
    const page = document.body.appendChild(new unknown());
    expect(page.shadowRoot!.querySelector('embed')!.hasAttribute('src')).toBe(false);
  });
});

describe('a msg of a build holding every locale', () => {
  it('gives the text in the locale of each call, with its interpolations where the translation moves them', async () => {
    await i18n.startI18n(catalogs, { locale: 'en' });
    const hello = evaluateModule<(name: string) => string>('const result = name => msg({ id: \'title\' })`Cart of ${name}`;');

    expect(hello('Ada')).toBe('Cart of Ada');
    await i18n.setLocale('it');
    expect(hello('Ada')).toBe('Ada: carrello');
  });

  it('is evaluated once out of a function: its text stays the one of when the module was loaded', async () => {
    await i18n.startI18n(catalogs, { locale: 'en' });
    const title = evaluateModule<string>('const name = \'Ada\';\nconst result = msg({ id: \'title\' })`Cart of ${name}`;');

    await i18n.setLocale('it');
    expect(title).toBe('Cart of Ada');
  });
});
