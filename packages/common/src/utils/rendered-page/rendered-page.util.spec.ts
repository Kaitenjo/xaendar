import { beforeEach, describe, expect, it, vi } from 'vitest';
import { scanElements } from '../html/scan-elements.util';
import { fillPageTemplate, isRedirectPage, type RenderedPage, streamPageTemplate, toPageRequest, toRenderedPage, writeRedirectPage } from './rendered-page.util';

vi.mock('../html/scan-elements.util', { spy: true });

const OUTLET = '<!--xd-ssr-->';

describe('toRenderedPage()', () => {
  it('gives the page of the HTML alone', () => {
    expect(toRenderedPage('<p>Hi</p>')).toEqual({ html: '<p>Hi</p>' });
  });

  it('keeps a page as it is', () => {
    const page = { html: '', status: 302, location: '/login' };
    expect(toRenderedPage(page)).toBe(page);
  });

  it.each([undefined, null, 3, {}])('refuses %s, which is no page', value => {
    expect(() => toRenderedPage(value as unknown as RenderedPage)).toThrow('render(url) gave no page');
  });
});

describe('toPageRequest()', () => {
  it('makes the request of an URL on the host the client names, with its headers and each value of a repeated one', () => {
    const request = toPageRequest('/account?tab=a', { host: 'shop.example.com:8080', cookie: 'session=1', 'x-forwarded-for': ['a', 'b'], ':path': '/account', missing: undefined });
    expect(request.url).toBe('http://shop.example.com:8080/account?tab=a');
    expect(request.method).toBe('GET');
    expect(request.headers.get('cookie')).toBe('session=1');
    expect(request.headers.get('x-forwarded-for')).toBe('a, b');
    expect([...request.headers.keys()]).toEqual(['cookie', 'host', 'x-forwarded-for']);
  });

  it('aborts with the signal given, the one of a visitor leaving', () => {
    const left = new AbortController();
    const { signal } = toPageRequest('/a', {}, undefined, left.signal);
    expect(signal.aborted).toBe(false);
    left.abort();
    expect(signal.aborted).toBe(true);
  });

  it('reads a host as a host only, localhost for none or one that is none', () => {
    expect(toPageRequest('/a', {}).url).toBe('http://localhost/a');
    expect(toPageRequest('/a', { host: 'evil.example/path?x' }).url).toBe('http://evil.example/a');
    expect(toPageRequest('/a', { host: 'not a host' }).url).toBe('http://localhost/a');
  });

  it('reads the host and the scheme of a request of HTTP/2 from its pseudo-headers', () => {
    const request = toPageRequest('/a', { ':authority': 'localhost:5173', ':scheme': 'https', ':path': '/a', cookie: 's=1' });
    expect(request.url).toBe('https://localhost:5173/a');
    expect([...request.headers.keys()]).toEqual(['cookie']);
    expect(toPageRequest('/a', { ':authority': 'localhost:5173', host: 'shop.example', ':scheme': 'http' }).url).toBe('http://shop.example/a');
    expect(toPageRequest('/a', { ':authority': ['a', 'b'], ':scheme': 'https' }).url).toBe('https://localhost/a');
  });

  it('makes the URL of a request over TLS on https', () => {
    expect(toPageRequest('/a', { host: 'localhost:5173' }, true).url).toBe('https://localhost:5173/a');
  });
});

describe('isRedirectPage()', () => {
  it('tells a status from 300 to 399 with a location', () => {
    expect(isRedirectPage({ html: '', status: 302, location: '/login' })).toBe(true);
    expect(isRedirectPage({ html: '', status: 300, location: '/a' })).toBe(true);
    expect(isRedirectPage({ html: '', status: 399, location: '/a' })).toBe(true);
  });

  it('tells no redirection without location, without status or out of the 3xx statuses', () => {
    expect(isRedirectPage({ html: '', status: 302 })).toBe(false);
    expect(isRedirectPage({ html: '', location: '/a' })).toBe(false);
    expect(isRedirectPage({ html: '', status: 299, location: '/a' })).toBe(false);
    expect(isRedirectPage({ html: '', status: 400, location: '/a' })).toBe(false);
  });
});

describe('fillPageTemplate()', () => {
  const template = `<html><head><title>App</title></head><body>${OUTLET}</body></html>`;

  it('writes the HTML in place of the outlet, its $ patterns as they are', () => {
    expect(fillPageTemplate(template, OUTLET, { html: '<p>$& $1</p>' })).toBe(`<html><head><title>App</title></head><body><p>$& $1</p></body></html>`);
  });

  it('writes the title, escaped, in place of the first title of the template', () => {
    expect(fillPageTemplate('<html><head><title lang="en">\nApp\n</title ></head><body><!--xd-ssr--></body></html>', OUTLET, { html: '', title: 'A & <b> $&' }))
      .toBe('<html><head><title>A &amp; &lt;b&gt; $&amp;</title></head><body></body></html>');
  });

  it('never takes the title of the page for the one of the template', () => {
    const html = '<svg><title>Icon</title></svg>';
    expect(fillPageTemplate(template, OUTLET, { html, title: 'Shop' })).toBe(`<html><head><title>Shop</title></head><body>${html}</body></html>`);
  });

  it('writes the title before the end of the head when the template has none, first without a head', () => {
    expect(fillPageTemplate(`<html><head></HEAD ><body>${OUTLET}</body></html>`, OUTLET, { html: '', title: 'Shop' })).toBe('<html><head><title>Shop</title></HEAD ><body></body></html>');
    expect(fillPageTemplate(OUTLET, OUTLET, { html: 'x', title: 'Shop' })).toBe('<title>Shop</title>x');
  });
});

describe('a template without outlet', () => {
  it('throws rather than writing the page nowhere, whole or in parts', () => {
    const template = '<html><body></body></html>';
    const message = 'The template of the page holds no <!--xd-ssr-->: write it where the page renders its root component, and keep the comments of the page if it is minified';
    expect(() => fillPageTemplate(template, OUTLET, { html: '<p></p>' })).toThrow(message);
    expect(() => streamPageTemplate(template, OUTLET, { html: '<p></p>' })).toThrow(message);
    expect(() => streamPageTemplate(template, OUTLET, { html: '<p></p>', stream: new ReadableStream() })).toThrow(message);
  });
});

describe('fillPageTemplate() head', () => {
  const head = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>App</title>'
    + '<link rel="canonical" href="/old"><link rel="icon" href="/favicon.ico">'
    + '<link rel="alternate" hreflang="en" href="/en/old"><link rel=Alternate hreflang=IT href="/it/old">'
    + '<meta name="Description" content="Old"><meta property="og:title" content="Old"><meta name="description" content="Twice">'
    + `</head><body>${OUTLET}</body></html>`;

  it('sets the lang of the html element, replacing the one written', () => {
    expect(fillPageTemplate(`<html><head></head><body>${OUTLET}</body></html>`, OUTLET, { html: '', lang: 'it"' }))
      .toBe(`<html lang="it&quot;"><head></head><body></body></html>`);
    expect(fillPageTemplate(`<HTML data-x="lang=en" LANG='en' class=a><head></head><body>${OUTLET}</body></HTML>`, OUTLET, { html: '', lang: 'it' }))
      .toBe(`<HTML data-x="lang=en" lang="it" class=a><head></head><body></body></HTML>`);
    expect(fillPageTemplate(`<html lang><head></head><body>${OUTLET}</body></html>`, OUTLET, { html: '', lang: 'en' }))
      .toBe(`<html lang="en"><head></head><body></body></html>`);
    expect(fillPageTemplate(`<html lang="en" dir=ltr><head></head><body>${OUTLET}</body></html>`, OUTLET, { html: '', lang: 'ar', dir: 'rtl' }))
      .toBe(`<html lang="ar" dir="rtl"><head></head><body></body></html>`);
    expect(fillPageTemplate(`<html class="a"><head></head><body>${OUTLET}</body></html>`, OUTLET, { html: '', dir: 'rtl' }))
      .toBe(`<html dir="rtl" class="a"><head></head><body></body></html>`);
  });

  it('writes no lang into a template without html element', () => {
    expect(fillPageTemplate(`<p>${OUTLET}</p>`, OUTLET, { html: 'x', lang: 'it', links: [{ rel: 'canonical', href: '/a' }] })).toBe('<link rel="canonical" href="/a"><p>x</p>');
  });

  it.each<[RenderedPage['htmlAttributes'], string, string]>([
    [{ 'data-theme': 'sepia' }, '<html>', '<html data-theme="sepia">'],
    [{ 'data-a': '1', 'data-b': '2' }, '<html lang="en">', '<html data-a="1" data-b="2" lang="en">'],
    [{ class: 'sepia', hidden: '' }, '<HTML CLASS="a b" id=x>', '<HTML hidden="" class="sepia" id=x>'],
    [{ 'DATA-Theme': 'sepia' }, '<html data-theme>', '<html data-theme="sepia">'],
    [{ class: undefined, id: null as unknown as undefined }, '<html class="a">', '<html class="a">'],
    [{}, '<html class="a">', '<html class="a">'],
    [{ title: '"><script>$&' }, '<html>', '<html title="&quot;&gt;&lt;script&gt;$&amp;">'],
    [{ 'data-theme': 'sepia' }, '', '']
  ])('sets the attributes %o of %s', (htmlAttributes, html, expected) => {
    expect(fillPageTemplate(`${html}<head></head>${OUTLET}`, OUTLET, { html: '', htmlAttributes })).toBe(`${expected}<head></head>`);
  });

  it('sets the lang and the dir of the page once, over the ones of its attributes', () => {
    const fill = (page: Partial<RenderedPage>): string => fillPageTemplate(`<html lang="en">${OUTLET}`, OUTLET, { html: '', htmlAttributes: { LANG: 'fr', dir: 'ltr' }, ...page });
    expect(fill({ lang: 'ar', dir: 'rtl' })).toBe('<html dir="rtl" lang="ar">');
    expect(fill({})).toBe('<html dir="ltr" lang="fr">');
  });

  it.each(['', 'x onload', 'x\tonload', 'x\nonload', 'x>', 'x=', 'x/', '\0'])('refuses an attribute named %j, which would write another one', name => {
    expect(() => fillPageTemplate(`<html>${OUTLET}`, OUTLET, { html: '', htmlAttributes: { [name]: undefined } })).toThrow(`htmlAttributes of the page: "${name}" is not a valid attribute name`);
  });

  it('replaces the links and metas with the same keys, removes the others with them and adds the rest before the end of the head', () => {
    const page = fillPageTemplate(head, OUTLET, {
      html: '<link rel="canonical" href="/page"><meta name="description" content="Page">',
      links: [
        { rel: 'canonical', href: '/a?b=1&c="2"' },
        { rel: 'alternate', hreflang: 'it', href: '/it/a' },
        { rel: 'alternate', hreflang: 'x-default', href: '/a' },
        { rel: 'canonical', href: '/twice' }
      ],
      meta: [
        { name: 'description', content: 'A <b>' },
        { property: 'og:title', content: 'A' },
        { property: 'og:url', content: '/a' },
        { content: 'None' }
      ]
    });
    expect(page).toBe('<!DOCTYPE html><html><head><meta charset="utf-8"><title>App</title>'
      + '<link rel="canonical" href="/a?b=1&amp;c=&quot;2&quot;"><link rel="icon" href="/favicon.ico">'
      + '<link rel="alternate" hreflang="en" href="/en/old"><link rel="alternate" href="/it/a" hreflang="it">'
      + '<meta name="description" content="A &lt;b&gt;"><meta property="og:title" content="A">'
      + '<link rel="alternate" href="/a" hreflang="x-default"><link rel="canonical" href="/twice">'
      + '<meta property="og:url" content="/a"><meta property="" content="None">'
      + '</head><body><link rel="canonical" href="/page"><meta name="description" content="Page"></body></html>');
  });

  it('writes every attribute of a link, several links of a relation told apart by their URL', () => {
    const template = `<html><head><link rel="Preload" href="/a.woff2" as="font"><link rel="preload" href="/c.png" as="image"></head><body>${OUTLET}</body></html>`;
    expect(fillPageTemplate(template, OUTLET, { html: '', links: [
      { rel: 'preload', href: '/b.woff2', as: 'font', type: 'font/woff2', crossorigin: 'anonymous' },
      { rel: 'preload', href: '/a.woff2', as: 'font', fetchpriority: 'high', media: '(min-width: 600px)', sizes: 'any', imagesrcset: 'a 1x', imagesizes: '100vw', integrity: 'sha384-x', referrerpolicy: 'no-referrer', title: 'T "x"' }
    ] })).toBe('<html><head><link rel="preload" href="/a.woff2" as="font" media="(min-width: 600px)" sizes="any" fetchpriority="high" imagesrcset="a 1x" imagesizes="100vw" integrity="sha384-x" referrerpolicy="no-referrer" title="T &quot;x&quot;">'
      + '<link rel="preload" href="/c.png" as="image"><link rel="preload" href="/b.woff2" as="font" type="font/woff2" crossorigin="anonymous"></head><body></body></html>');
  });

  it('writes the structured data as JSON-LD scripts in place of the ones of the head, never ended by what they hold', () => {
    const template = `<html><head><script type="module" src="/app.js"></script><script type=" Application/LD+JSON ">{"old":1}</script><title>T</title><script type="application/ld+json">{"open":`;
    expect(fillPageTemplate(`${template}2}</script></head><body><script type="application/ld+json">{"body":1}</script>${OUTLET}</body></html>`, OUTLET, { html: '', jsonLd: [{ name: '</script><!--' }, 7] }))
      .toBe('<html><head><script type="module" src="/app.js"></script><title>T</title>'
        + '<script type="application/ld+json">{"name":"\\u003c/script>\\u003c!--"}</script><script type="application/ld+json">7</script></head><body><script type="application/ld+json">{"body":1}</script></body></html>');
    // none given leaves the ones of the template, an empty list removes them, one never ended runs to the end
    expect(fillPageTemplate(`${template}2}</script></head>${OUTLET}`, OUTLET, { html: '', lang: 'it' })).toContain('{"old":1}');
    expect(fillPageTemplate(`${template}2}</script></head>${OUTLET}`, OUTLET, { html: '', jsonLd: [] })).toBe('<html><head><script type="module" src="/app.js"></script><title>T</title></head>');
    // what JSON cannot write is left out
    expect(fillPageTemplate(`<head></head>${OUTLET}`, OUTLET, { html: '', jsonLd: [undefined, { id: 1 }, () => 1] })).toBe('<head><script type="application/ld+json">{"id":1}</script></head>');
    expect(fillPageTemplate(`${template}${OUTLET}`, OUTLET, { html: '', jsonLd: [] })).toBe('<html><head><script type="module" src="/app.js"></script><title>T</title>');
  });

  it('reads the head only, before the body, and never what a comment or a script holds', () => {
    const template = `<html><head><!-- <link rel="canonical" href="/c"> --><script>"<meta name=description content=s>"</script></head>`
      + `<body><link rel="canonical" href="/b">${OUTLET}</body></html>`;
    expect(fillPageTemplate(template, OUTLET, { html: '', links: [{ rel: 'canonical', href: '/a' }], meta: [{ name: 'description', content: 'd' }] }))
      .toBe(`<html><head><!-- <link rel="canonical" href="/c"> --><script>"<meta name=description content=s>"</script>`
        + `<link rel="canonical" href="/a"><meta name="description" content="d"></head><body><link rel="canonical" href="/b"></body></html>`);
  });

  it('writes the links and metas left after the last element of the head when the template leaves out </head>, before the first one of the body', () => {
    const page = { html: '', title: 'New', links: [{ rel: 'canonical', href: '/a' }], meta: [{ name: 'description', content: 'D' }], jsonLd: [{ name: 'N' }] };
    const added = '<link rel="canonical" href="/a"><meta name="description" content="D"><script type="application/ld+json">{"name":"N"}</script>';
    const start = '<!doctype html><html lang="en"><meta charset="utf-8"><title>';
    expect(fillPageTemplate(`${start}Old</title>\n<body>${OUTLET}</body></html>`, OUTLET, page)).toBe(`${start}New</title>${added}\n<body></body></html>`);
    expect(fillPageTemplate(`${start}Old</title><script src="/a.js"></script >\n text <div>${OUTLET}</div><link rel="canonical" href="/body">`, OUTLET, page))
      .toBe(`${start}New</title><script src="/a.js"></script >${added}\n text <div></div><link rel="canonical" href="/body">`);
    expect(fillPageTemplate(`<!doctype html><body>${OUTLET}`, OUTLET, { ...page, links: [], meta: [], jsonLd: [] })).toBe('<!doctype html><title>New</title><body>');
  });

  it('writes the head before the page when nothing opens the body before it, not after the scripts the template holds after it', () => {
    expect(fillPageTemplate(`<!doctype html><title>Old</title>${OUTLET}<script src="/a.js"></script>`, OUTLET, { html: '<x-page></x-page>', title: 'New', links: [{ rel: 'canonical', href: '/a' }] }))
      .toBe('<!doctype html><title>New</title><link rel="canonical" href="/a"><x-page></x-page><script src="/a.js"></script>');
  });

  it('ignores a link without rel', () => {
    expect(fillPageTemplate(`<link href="/x">${OUTLET}`, OUTLET, { html: '', links: [{ rel: 'canonical', href: '/a' }], meta: [] }))
      .toBe('<link href="/x"><link rel="canonical" href="/a">');
  });

  it('writes into the real end of the head, never into a script, a comment or a noscript', () => {
    const head = '<html><head><script>var s = "</head>";</script><!-- </head> --><noscript><link rel="canonical" href="/n"></noscript><title>A</title>';
    expect(fillPageTemplate(`${head}</head><body>${OUTLET}</body></html>`, OUTLET, { html: '', title: 'B', links: [{ rel: 'canonical', href: '/a' }] }))
      .toBe('<html><head><script>var s = "</head>";</script><!-- </head> --><noscript><link rel="canonical" href="/n"></noscript><title>B</title>'
        + '<link rel="canonical" href="/a"></head><body></body></html>');
    expect(fillPageTemplate(`<html><head><script>"</head>"</script></head><body>${OUTLET}</body></html>`, OUTLET, { html: '', title: 'B' }))
      .toBe('<html><head><script>"</head>"</script><title>B</title></head><body></body></html>');
  });

  it('writes before a comment left open, and a title without end tag up to the end', () => {
    expect(fillPageTemplate(`<html><head><meta charset="utf-8"><!-- open ${OUTLET}`, OUTLET, { html: 'x', title: 'B', links: [{ rel: 'canonical', href: '/a' }] }))
      .toBe('<html><head><meta charset="utf-8"><title>B</title><link rel="canonical" href="/a"><!-- open x');
    expect(fillPageTemplate(`<html><head><title>A${OUTLET}`, OUTLET, { html: 'x', title: 'B' })).toBe('<html><head><title>B</title>x');
    expect(fillPageTemplate(`<html><head><meta name="description" content="Old"><body><meta name="description" content="Body">${OUTLET}`, OUTLET, { html: '', meta: [{ name: 'description', content: 'New' }, { name: 'author', content: 'A' }] }))
      .toBe('<html><head><meta name="description" content="New"><meta name="author" content="A"><body><meta name="description" content="Body">');
  });

  it('leaves out what data hold as null, with the link or the meta it is the value of', () => {
    const missing = null as unknown as string;
    expect(fillPageTemplate(head, OUTLET, {
      html: '',
      title: missing,
      lang: missing,
      dir: missing,
      links: [{ rel: 'canonical', href: missing }, { rel: 'icon', href: '/icon.svg', type: missing, hreflang: missing }],
      meta: [{ name: 'description', content: missing }, { name: missing, property: 'og:title', content: 'New' }]
    })).toBe(head.replace('/favicon.ico', '/icon.svg').replace('property="og:title" content="Old"', 'property="og:title" content="New"').replace(OUTLET, ''));
  });

  it('writes nothing for empty links and metas', () => {
    expect(fillPageTemplate(head, OUTLET, { html: '', links: [], meta: [] })).toBe(head.replace(OUTLET, ''));
  });
});

describe('streamPageTemplate()', () => {
  /**
   * Reads the chunks of a document to its end.
   */
  const readAll = async (stream: ReadableStream<Uint8Array<ArrayBuffer>>): Promise<string[]> => {
    const decoder = new TextDecoder();
    const chunks = new Array<string>();
    for await (const chunk of stream) {
      chunks.push(decoder.decode(chunk));
    }

    return chunks;
  };

  /**
   * A page followed by the parts given.
   */
  const page = (parts: readonly string[], cancel?: (reason: unknown) => void): RenderedPage => ({
    html: '<x-page>$&</x-page>',
    title: 'Page',
    stream: new ReadableStream<string>({
      start: controller => {
        parts.forEach(part => controller.enqueue(part));
        !cancel && controller.close();
      },
      cancel
    })
  });

  it('writes a page without parts at once, as fillPageTemplate does', async () => {
    const template = '<title>x</title><script type="module" src="/main.js"></script><body><!--xd-ssr--></body>';
    expect(await readAll(streamPageTemplate(template, '<!--xd-ssr-->', { html: 'é', title: 'Page' }))).toEqual([fillPageTemplate(template, '<!--xd-ssr-->', { html: 'é', title: 'Page' })]);
  });

  it('sets the attributes of the html element', async () => {
    const page = { html: '', htmlAttributes: { 'data-theme': 'sepia' }, stream: new ReadableStream<string>({ start: controller => controller.close() }) };
    expect(await new Response(streamPageTemplate(`<html><body>${OUTLET}</body></html>`, OUTLET, page)).text()).toBe('<html data-theme="sepia"><body></body></html>');
  });

  it('throws for a page it cannot write, leaving its parts to the caller', () => {
    const failing = { ...page(['<i></i>']), jsonLd: [1n] };
    expect(() => streamPageTemplate(`<html><body>${OUTLET}</body></html>`, OUTLET, failing)).toThrow(TypeError);
    expect(failing.stream!.locked).toBe(false);
  });

  it('sends the document up to the end of its body, each part, then its end', async () => {
    expect(await readAll(streamPageTemplate('<html><head><title>x</title></head><body><!--xd-ssr--><footer></footer></BODY></html>', '<!--xd-ssr-->', page(['one', 'two'])))).toEqual([
      '<html><head><title>Page</title></head><body><x-page>$&</x-page><footer></footer>',
      'one',
      'two',
      '</BODY></html>'
    ]);
    expect(await readAll(streamPageTemplate('<title>x</title><!--xd-ssr-->', '<!--xd-ssr-->', page(['one'])))).toEqual(['<title>Page</title><x-page>$&</x-page>', 'one', '']);
  });

  it('finds the end of the body whatever letters the template holds, one whose lowercase is longer included', async () => {
    const template = '<html><head><title>x</title><meta name="description" content="İstanbul İletişim"><script type="module" src="/a.js"></script></head><body><!--xd-ssr--></body></html>';
    expect(await readAll(streamPageTemplate(template, '<!--xd-ssr-->', page(['one'])))).toEqual([
      '<html><head><title>Page</title><meta name="description" content="İstanbul İletişim"><link rel="modulepreload" href="/a.js"></head><body><x-page>$&</x-page><script async type="module" src="/a.js"></script>',
      'one',
      '</body></html>'
    ]);
  });

  it('never takes for the end of the body the one a script or a comment holds, and leaves in place what follows it', async () => {
    const open = '<body><!--xd-ssr--><script>write("</body>")</script><!-- </body> -->';
    expect(await readAll(streamPageTemplate(open, '<!--xd-ssr-->', page(['one'])))).toEqual([`<title>Page</title>${open.replace('<!--xd-ssr-->', () => '<x-page>$&</x-page>')}`, 'one', '']);
    expect(await readAll(streamPageTemplate('<!--xd-ssr--></body>', '<!--xd-ssr-->', page(['one'])))).toEqual(['<title>Page</title><x-page>$&</x-page>', 'one', '</body>']);
    expect(await readAll(streamPageTemplate('<body><!--xd-ssr--></body><script type="module">a()</script><script type="module" src="/b.js"></script></html>', '<!--xd-ssr-->', page(['one'])))).toEqual([
      '<title>Page</title><body><x-page>$&</x-page><script async type="module">a()</script><script async type="module" src="/b.js"></script>',
      'one',
      '</body><link rel="modulepreload" href="/b.js"></html>'
    ]);
  });

  it('writes the module scripts after the page as async, preloaded where they were, the ones with async or defer and the others left', async () => {
    const template = [
      '<head><title>x</title>',
      '<script type="Module" crossorigin src="/a.js?x=1&amp;y=2" nonce="n" integrity="sha256-x"></script>',
      '<script type="module">start("</div>")</script>',
      '<script type="module" async src="/b.js"></script><script defer type="module" src="/c.js"></script><script src="/d.js"></script><script type="application/json">{}</script>',
      '</head><body><!--xd-ssr--></body>'
    ].join('');
    expect(await readAll(streamPageTemplate(template, '<!--xd-ssr-->', page([])))).toEqual([
      [
        '<head><title>Page</title>',
        '<link rel="modulepreload" href="/a.js?x=1&amp;y=2" crossorigin integrity="sha256-x" nonce="n">',
        '<script type="module" async src="/b.js"></script><script defer type="module" src="/c.js"></script><script src="/d.js"></script><script type="application/json">{}</script>',
        '</head><body><x-page>$&</x-page>',
        '<script async type="Module" crossorigin src="/a.js?x=1&amp;y=2" nonce="n" integrity="sha256-x"></script>',
        '<script async type="module">start("</div>")</script>'
      ].join(''),
      '</body>'
    ]);
  });

  it('takes a script left open up to the end of the template', async () => {
    expect(await readAll(streamPageTemplate('<!--xd-ssr--><script type="module">start()', '<!--xd-ssr-->', page([])))).toEqual(['<title>Page</title><x-page>$&</x-page><script async type="module">start()', '']);
  });

  it('ends the rendering of the page once cancelled', async () => {
    const cancel = vi.fn();
    const reader = streamPageTemplate('<!--xd-ssr-->', '<!--xd-ssr-->', page([], cancel)).getReader();
    await reader.read();
    await reader.cancel('left');
    expect(cancel).toHaveBeenCalledWith('left');
  });
});

describe('the reading of a template', () => {
  beforeEach(() => {
    vi.mocked(scanElements).mockClear();
  });

  it('happens once for all the pages written into it, whatever their head holds', () => {
    const template = `<html lang="en"><head><title>Once</title></head><body>${OUTLET}</body></html>`;
    expect(fillPageTemplate(template, OUTLET, { html: 'a', title: 'A', lang: 'it', meta: [{ name: 'robots', content: 'all' }] })).toBe('<html lang="it"><head><title>A</title><meta name="robots" content="all"></head><body>a</body></html>');
    expect(fillPageTemplate(template, OUTLET, { html: 'b', title: 'B' })).toBe('<html lang="en"><head><title>B</title></head><body>b</body></html>');
    expect(fillPageTemplate(template, OUTLET, { html: 'c' })).toBe('<html lang="en"><head><title>Once</title></head><body>c</body></html>');
    expect(scanElements).toHaveBeenCalledTimes(1);
  });

  it('happens once for its module scripts and once for its head when the pages have parts', async () => {
    const template = `<head><script type="module" src="/once.js"></script></head><body>${OUTLET}</body>`;
    const write = (title: string) => new Response(streamPageTemplate(template, OUTLET, { html: '', title, stream: new ReadableStream({ start: controller => controller.close() }) })).text();
    for (const title of ['A', 'B']) {
      expect(await write(title)).toBe(`<head><link rel="modulepreload" href="/once.js"><title>${title}</title></head><body><script async type="module" src="/once.js"></script></body>`);
    }

    expect(scanElements).toHaveBeenCalledTimes(2);
  });

  it('happens again for another outlet', () => {
    const template = '<title>x</title><!--a--><!--b-->';
    expect(fillPageTemplate(template, '<!--a-->', { html: '1' })).toBe('<title>x</title>1<!--b-->');
    expect(fillPageTemplate(template, '<!--b-->', { html: '2' })).toBe('<title>x</title><!--a-->2');
  });

  it('is kept for the last templates only', () => {
    const fill = (index: number): string => fillPageTemplate(`<title>${index}</title>${OUTLET}`, OUTLET, { html: '' });
    for (let i = 0; i <= 32; i++) {
      fill(i);
    }

    vi.mocked(scanElements).mockClear();
    fill(32);
    fill(1);
    expect(scanElements).not.toHaveBeenCalled();
    fill(0);
    expect(scanElements).toHaveBeenCalledTimes(1);
  });
});

describe('writeRedirectPage()', () => {
  it('goes to the URL by a refresh, a canonical link and a link, escaped', () => {
    const page = writeRedirectPage('/a?b=1&c="<x>"');
    const url = '/a?b=1&amp;c=&quot;&lt;x&gt;&quot;';
    expect(page).toContain(`<meta http-equiv="refresh" content="0; url=${url}">`);
    expect(page).toContain(`<link rel="canonical" href="${url}">`);
    expect(page).toContain(`<a href="${url}">/a?b=1&amp;c="&lt;x&gt;"</a>`);
    expect(page).not.toContain('<script');
  });
});
