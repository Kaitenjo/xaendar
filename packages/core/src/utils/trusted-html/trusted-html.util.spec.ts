import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * A `TrustedHTML` of the fake Trusted Types of these specs: the HTML and the name of the policy that created it.
 */
class FakeTrustedHtml {
  public constructor(public readonly html: string, public readonly policy: string) {}
}

/**
 * Installs a fake `trustedTypes`, refusing the policies named in `refused`.
 */
function installTrustedTypes(refused: string[] = []): ReturnType<typeof vi.fn> {
  const createPolicy = vi.fn((name: string, rules: { createHTML(html: string): string; createScript(script: string): string; createScriptURL(url: string): string }) => {
    if (refused.includes(name)) {
      throw new TypeError(`Policy ${name} disallowed`);
    }

    return {
      createHTML: (html: string) => new FakeTrustedHtml(rules.createHTML(html), name),
      createScript: (script: string) => ({ script: rules.createScript(script) }),
      createScriptURL: (url: string) => ({ url: rules.createScriptURL(url) })
    };
  });
  vi.stubGlobal('trustedTypes', { createPolicy });
  return createPolicy;
}

/**
 * Loads the module again, so that it creates its policies again.
 */
async function load(): Promise<typeof import('./trusted-html.util')> {
  vi.resetModules();
  return import('./trusted-html.util');
}

describe('toTrustedHtml', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives the HTML itself where the browser does not support Trusted Types', async () => {
    const { toTrustedHtml } = await load();

    expect(toTrustedHtml('<b>a</b>', 'xaendar#template')).toBe('<b>a</b>');
  });

  it('gives a TrustedHTML of the policy, created once', async () => {
    const createPolicy = installTrustedTypes();
    const { toTrustedHtml, TEMPLATE_CONTENT_POLICY } = await load();

    expect(toTrustedHtml('<b>a</b>', TEMPLATE_CONTENT_POLICY)).toEqual(new FakeTrustedHtml('<b>a</b>', 'xaendar#template'));
    expect(toTrustedHtml('<i>b</i>', TEMPLATE_CONTENT_POLICY)).toEqual(new FakeTrustedHtml('<i>b</i>', 'xaendar#template'));
    expect(createPolicy).toHaveBeenCalledOnce();
  });

  it('gives the HTML itself when the Content-Security-Policy does not allow the policy, trying to create it once', async () => {
    const createPolicy = installTrustedTypes(['xaendar#template']);
    const { toTrustedHtml } = await load();

    expect(toTrustedHtml('<b>a</b>', 'xaendar#template')).toBe('<b>a</b>');
    expect(toTrustedHtml('<b>a</b>', 'xaendar#template')).toBe('<b>a</b>');
    expect(createPolicy).toHaveBeenCalledOnce();
  });
});

describe('toTrustedAttribute', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives the text itself where the browser does not support Trusted Types, or refuses the policy', async () => {
    expect((await load()).toTrustedAttribute('srcdoc', '<b>a</b>')).toBe('<b>a</b>');

    installTrustedTypes(['xaendar#template']);
    expect((await load()).toTrustedAttribute('srcdoc', '<b>a</b>')).toBe('<b>a</b>');
  });

  it('gives what each attribute asks for, from the policy of the templates', async () => {
    const createPolicy = installTrustedTypes();
    const { toTrustedAttribute } = await load();

    expect(toTrustedAttribute('srcDoc', '<b>a</b>')).toEqual(new FakeTrustedHtml('<b>a</b>', 'xaendar#template'));
    expect(toTrustedAttribute('onLoad', 'init()')).toEqual({ script: 'init()' });
    expect(toTrustedAttribute('data', '/a.svg')).toEqual({ url: '/a.svg' });
    expect(createPolicy).toHaveBeenCalledOnce();
  });
});
