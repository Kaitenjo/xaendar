import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, expectNone, wait } from './lib/assert.mjs';
import { Random } from './lib/random.mjs';

/*
  The attacks on the application in Chromium, through the proxy in front of its server.
*/

const { chromium } = createRequire(import.meta.url)('playwright');

/**
 * Texts that run `pwn()` where they are read as markup, as a URL or as a script.
 */
const PAYLOADS = [
  '"><script>pwn()</script>', '</xmp><img src=x onerror=pwn()>', '/xmp><img src=x onerror=pwn()><', '</title></textarea></style></noscript></template></script><svg onload=pwn()>',
  '--><img src=x onerror=pwn()>', '<!--><img src=x onerror=pwn()>-->', 'javascript:pwn()', 'java\nscript:pwn()', '\u0001javascript:pwn()', 'data:text/html,<script>pwn()</script>',
  'red;} * {color:red} </style><img src=x onerror=pwn()>', 'url(x)}</style><script>pwn()</script>',
  '<math><mtext><table><mglyph><style><!--</style><img title="--&gt;&lt;img src=1 onerror=pwn()&gt;">', '<svg></p><style><a id="</style><img src=1 onerror=pwn()>">',
  '<noscript><p title="</noscript><img src=x onerror=pwn()>">', '<form><math><mtext></form><form><mglyph><style></math><img src onerror=pwn()>',
  '<a href="java&#10;script:pwn()">k</a><a href="&#x6a;avascript&colon;pwn()">k</a>', '<img src="x" alt="`onerror=pwn()">', '<child-box data-xd-inputs=\'{"text":"x"}\'>', '\u2028</script\u2029>',
  '<div></div></template></template></echo-page><script>pwn()</script>', '<!--xd-a:1:0--><img src=x onerror=pwn()>', '<x onclick=pwn()>', '<select><template><style></template></select><img src=x onerror=pwn()>',
  '<table><div><b><a href="x"><table><img src=x onerror=pwn()>', '<!--<script>', '<plaintext>', '$\'$`$&<!--xd-ssr-->', '{{constructor.constructor("pwn()")()}}', '{ pwn() }'
];

/**
 * URLs that run a script when followed.
 */
const SCRIPT_URLS = [
  'javascript:pwn()', 'JaVaScRiPt:pwn()', ' javascript:pwn()', '\u0001javascript:pwn()', 'java\tscript:pwn()', 'java\nscript:pwn()', 'java\rscript:pwn()', '\u0000javascript:pwn()',
  'javascript\t:pwn()', 'vbscript:pwn()', 'data:text/html,<script>pwn()</script>', 'DATA:text/html;base64,PHNjcmlwdD5wd24oKTwvc2NyaXB0Pg==', ' \n data:text/html,x', 'javascript:pwn()//http://shop.example'
];

/**
 * Markup of the framework itself, or of a page, written by a user.
 */
const FORGED = [
  '<img name=querySelector id=querySelector><img name=body><form id=forms name=readyState><input name=submit></form>',
  '<admin-page data-xd-inputs=\'{"x":1}\' data-xd-hydrate=never data-xd-client>x</admin-page><pay-page DATA-XD-HYDRATE=never data-xd-state=1>',
  '<script type="application/json" data-xd-state>{"xaendar.router":{}}</script><style data-xd-style=0>*{display:none}</style><template data-xd-part="1:0">EVIL</template>',
  '<template shadowrootmode=open>EVIL</template><div><template shadowrootmode=open><script>pwn()</script></template></div>',
  '<!--xd-a:1:1--><!--/xd-for--><!--xd-if:0--><!--/xd-if--><!--xd-c-->x', '<slot name=x></slot><div slot=x part=y is=pay-page>z</div><button is=pay-page>q</button>',
  '</div></div></html-page></template><h1>OUT</h1>', '<table><div>foster</div><tr><td>x</table>', '<pre>\n\nx</pre><textarea>\nq</textarea>', '<svg><desc><b>x</svg>',
  '<a href=x><a href=y>n</a></a><b><p>1</b>2', `${'<div>'.repeat(600)}deep`, 'a\u0000b\r\nd\u202Ee', '<a title="\u0000&#0;&#xD800;">x</a>', '<nobr>a<nobr>b', '<button><button>x',
  '<select><option>a<b>c</select>', '<details open ontoggle=pwn()><summary>s', '<input type=image src=x name=body form=f formaction=javascript:pwn()>'
];

/**
 * Values that try to add a declaration, a rule or a request to a style, with the key they are given to.
 */
const STYLES = [
  ['red;position:fixed;inset:0;background:url(/stolen?1)', ''], ['red}*{position:fixed}', ''], ['red;position:fixed', '--x'], ['red/*', ''], ['"}body{position:fixed}', '--q'],
  ['</style><img src=x onerror=pwn()>', ''], ['</style><img src=x onerror=pwn()>', '--z'], ['\\', ''], ['red\\;position:fixed', ''], ['expression(pwn())', 'width'],
  ['red', 'position:fixed;color'], ['red!important;position:fixed', ''], ['red\n;position:fixed', ''], ['{};position:fixed', '--y']
];

/**
 * Where a link chosen by someone else may point.
 */
const AWAY = [
  'javascript:pwn()', 'data:text/html,x', 'http://localhost@evil.test/', '//evil.test', '/\\evil.test', '\\\\evil.test', '/\t/evil.test', 'http:/evil.test', 'http://localhost.evil.test',
  'filesystem:http://localhost/x', 'view-source:http://localhost/', '..//evil.test', './/evil.test', 'https://evil.test', '/.//evil.test', 'blob:http://localhost/abc'
];

/**
 * Keys of a list that break a careless map, comment or serialization.
 */
const KEYS = {
  'names of the prototype': ['__proto__', 'constructor', 'toString', ''],
  'the same key twice': [1, 1, 2, 2],
  'several types': [1, '1', null, true, 'true'],
  'objects': [{ a: 1 }, { a: 1 }, [1], [1]],
  'ends of comments': ['--><img src=x onerror=pwn()>', '-->', '--!>', '>', '->', 'a--b', 'xd-item:1', '/xd-for'],
  'characters of control': ['a\u0000b', '\r', '\r\n', '\n', '\u202Ex', '\uFEFF'],
  'numbers': [1e308, -0, 0, 1e21, 0.1]
};

/**
 * Pieces of random HTML: elements, attributes and texts that parsers read differently.
 */
const TAGS = [
  'svg', 'math', 'a', 'b', 'p', 'table', 'tr', 'td', 'tbody', 'caption', 'colgroup', 'select', 'option', 'style', 'title', 'textarea', 'noscript', 'iframe', 'xmp', 'plaintext', 'template',
  'script', 'img', 'div', 'form', 'button', 'mi', 'mo', 'mtext', 'mglyph', 'malignmark', 'annotation-xml', 'foreignObject', 'desc', 'animate', 'set', 'use', 'li', 'h1', 'br', 'noembed',
  'noframes', 'frameset', 'body', 'html', 'head', 'input', 'link', 'object', 'embed', 'video', 'source', 'ruby', 'rt', 'pre', 'font', 'nobr'
];
const ATTRIBUTES = [
  'href="javascript:pwn()"', 'href=" &#1;java&Tab;script&colon;pwn()"', 'src=x onerror=pwn()', 'onload=pwn()', 'xlink:href="data:text/html,x"', 'src="//evil.test"', 'src="/&bsol;evil.test"',
  'src="https:evil.test"', 'title="</style><img src=x onerror=pwn()>"', 'title=\'"><img src=x onerror=pwn()>\'', 'encoding="text/html"', 'attributeName=href', 'attributeName="xlink:href"',
  'attributename=&#x68;ref', 'to="javascript:pwn()"', 'values="javascript:pwn()"', 'srcset="javascript:pwn() 1x, data:text/html,x 2x"', 'data-xd-inputs="{}"', 'color=red', '/', 'id=a', 'name=body',
  'srcdoc="<script>pwn()</script>"', 'href="&#x6A&#x61vascript:pwn()"', 'is=x', '="', 'a=`'
];
const TEXTS = [
  'x', '<', '</', '<!--', '-->', '--!>', '<![CDATA[', ']]>', '<!', '<?', '&lt;img src=x onerror=pwn()&gt;', '&amp;lt;', '\0', '\r', '</style>', '</title>', '</textarea>', '</noscript>', '</svg>',
  '</math>', '</p>', '</br>', '"', '\'', '>', '<!-->', '<!--->', '<a <b', '<\u0131mg>'
];

/**
 * Texts repeated thousands of times, which a sanitizer reading them again and again would never finish.
 */
const REPEATED = [
  '<div>', '<a>', '<p>', '<ul><li>', '</b>', '<table><tr><td>', '<ruby><rt>', '<h1>', '<', '<!', '<!--', '<!-- -- ', '--!', '<![CDATA[', '<?', '<script>', '<script></scrip', '<style></styl', '<template>',
  '<noscript></', '>', '<object>', '<a title="', '<a title=\'x" ', '<textarea></textare', '<title></', '<plaintext>', '<svg><style><', '<dl><dd><div>', '<select><option>', '<a href=x ', '&#', '&a', '\0'
];
const REPEATED_IN_ATTRIBUTE = ['&#', '&#x26;', '&a', '\t', '/ ', '=', 'a 1x(,', ',', 'a, '];

/**
 * The code each page runs first: `pwn()` counts the scripts of an attack, `find()` looks for an element through the
 * shadow roots, and the violations of the policy are collected.
 */
function prepare() {
  Object.assign(window, {
    scriptsRun: 0,
    violations: [],
    pwn: () => { window.scriptsRun++; },
    find: (selector, root = document) => {
      const found = root.querySelector(selector);
      if (found) {
        return found;
      }

      for (const element of root.querySelectorAll('*')) {
        const inside = element.shadowRoot && window.find(selector, element.shadowRoot);
        if (inside) {
          return inside;
        }
      }

      return null;
    }
  });
  document.addEventListener('securitypolicyviolation', event => window.violations.push(`${event.violatedDirective} ${event.blockedURI} ${event.sample}`));
}

/**
 * Reads what an attack may have left in a page, its shadow roots included: scripts that ran, attributes holding code
 * and URLs running it.
 */
function inspect() {
  const found = window.scriptsRun ? [`${window.scriptsRun} scripts ran`] : [];
  const visit = root => {
    // A <link> runs no script, whatever its URL
    for (const element of root.querySelectorAll(':not(link)')) {
      for (const { name, value } of element.attributes) {
        const isUrl = ['href', 'xlink:href', 'src', 'action', 'formaction'].includes(name);
        // As the browser reads it: spaces around it and control characters inside are ignored
        // eslint-disable-next-line no-control-regex
        if (name.startsWith('on') || isUrl && /^(?:javascript|vbscript|data:text)/i.test(value.replace(/[\u0000-\u0020]/g, ''))) {
          found.push(element.outerHTML.slice(0, 160));
        }
      }

      if (element.shadowRoot) {
        visit(element.shadowRoot);
      }
    }
  };
  visit(document);
  return found;
}

/**
 * The attacks in the browser.
 *
 * @param context - The origin of the site, the port of another one, the seed and how many times to repeat the random
 * attacks.
 * @returns The attacks, by name, and what closes the browser.
 */
export async function browserAttacks({ site, api, seed, rounds }) {
  const browser = await chromium.launch();

  /**
   * Opens a page with cookies of its own.
   *
   * @param use - What to do with the page and its context.
   * @param cookies - The cookies.
   * @returns What `use` gives.
   */
  const withPage = async (use, cookies = {}) => {
    const context = await browser.newContext();
    try {
      // Nothing leaves the computer
      await context.route(({ hostname }) => !['localhost', '127.0.0.1'].includes(hostname), route => route.abort());
      await context.addInitScript(prepare);
      await context.addCookies(Object.entries(cookies).map(([name, value]) => ({ name, value, url: site })));
      return await use(await context.newPage(), context);
    } finally {
      await context.close();
    }
  };

  /**
   * Opens a URL and waits until its components run.
   *
   * @param page - The page.
   * @param path - The path.
   * @returns The response.
   */
  const open = async (page, path) => {
    const response = await page.goto(site + path);
    await page.waitForFunction(() => window.target !== undefined);
    // The parts sent late, the hydration and the images failing to load
    await page.waitForTimeout(60);
    return response;
  };

  /**
   * Opens the pages of several items, a few at a time.
   *
   * @param items - The items.
   * @param check - Checks one of them in a page, giving what got through.
   * @param cookies - The cookies of the pages.
   * @returns What got through.
   */
  const openAll = async (items, check, cookies) => {
    const queue = [...items];
    const broken = [];
    await Promise.all(Array.from({ length: 4 }, () => withPage(async page => {
      while (queue.length) {
        const item = queue.shift();
        const found = await check(page, item);
        if (found?.length) {
          broken.push([item, found]);
        }
      }
    }, cookies)));
    return broken;
  };

  return {
    'XSS through data': async () => {
      const paths = ['/echo?q=', '/stream?q=', '/api?q=', '/rows?keys='];
      const items = paths.flatMap(path => PAYLOADS.map(text => path + encodeURIComponent(path.startsWith('/rows') ? JSON.stringify([text]) : text)));
      const broken = await openAll(items, async (page, path) => {
        await open(page, path);
        return page.evaluate(inspect);
      });
      expectNone('A text of the URL became code', broken);
      return `${items.length} pages with ${PAYLOADS.length} payloads`;
    },

    'XSS through the head of the page': async () => {
      const broken = await openAll(PAYLOADS, async (page, text) => {
        await open(page, `/head?t=${encodeURIComponent(text)}`);
        const title = await page.title();
        // The title of the page is the text itself, but for the spaces and the control characters a browser drops
        // eslint-disable-next-line no-control-regex
        const same = title.replace(/[\u0000-\u0020\s]/g, '') === text.replace(/[\u0000-\u0020\s]/g, '');
        return [...await page.evaluate(inspect), ...same ? [] : [`title ${title}`]];
      });
      expectNone('A text in the head became code', broken);
      return `${PAYLOADS.length} payloads in the title, the language, the metas, the links and the structured data`;
    },

    'Dangerous URLs': async () => {
      const broken = await openAll(SCRIPT_URLS, async (page, url) => {
        await open(page, `/echo?q=${encodeURIComponent(url)}`);
        const found = await page.evaluate(inspect);
        await page.evaluate(() => ['#href', '#formaction', '#xlink'].forEach(selector => window.find(selector).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))));
        await page.waitForTimeout(50);
        return [...found, ...await page.evaluate(() => window.scriptsRun ?? 0) ? ['ran once clicked'] : []];
      });
      expectNone('A URL ran a script', broken);
      return `${SCRIPT_URLS.length} URLs in links, forms, buttons, images and SVG`;
    },

    'HTML from a user': () => withPage(async page => {
      await open(page, '/login');
      const count = 40_000 * rounds;
      const random = new Random(seed);
      let bad = [];
      for (let done = 0; done < count && !bad.length; done += 2000) {
        const documents = Array.from({ length: 2000 }, () => Array.from({ length: 1 + random.next(9) }, () => {
          const kind = random.next(10);
          const attribute = () => random.next(2) ? ` ${random.pick(ATTRIBUTES)}` : '';
          return kind < 5 ? `<${random.pick(TAGS)}${attribute()}${attribute()}>` : kind < 7 ? `</${random.pick(TAGS)}>` : random.pick(TEXTS);
        }).join(''));
        bad = await page.evaluate(sanitizeAll, { documents, tags: TAGS });
      }

      expectNone('The sanitizer let something through', bad);
      expect(await page.evaluate(() => window.scriptsRun) === 0, 'A script of the HTML ran');
      return `${count} random documents, each parsed twice`;
    }),

    'Framework markup forged in user HTML': async () => {
      const read = page => page.evaluate(() => {
        const shown = ['#strict', '#wide'].map(selector => window.find(selector));
        return {
          html: shown.map(element => element.innerHTML),
          marked: shown.flatMap(element => Array.from(element.querySelectorAll('*'))).filter(element => element.shadowRoot || element.getAttributeNames().some(name => name.startsWith('data-xd') || ['is', 'slot', 'part'].includes(name))).map(element => element.outerHTML.slice(0, 160)),
          comments: shown.some(element => element.innerHTML.includes('<!--')),
          hijacked: typeof document.querySelector !== 'function' || !(document.body instanceof HTMLBodyElement)
        };
      });
      const broken = await openAll(FORGED, async (page, html) => {
        const path = `/html?h=${encodeURIComponent(html)}`;
        await open(page, path);
        const server = await read(page);
        const found = await page.evaluate(inspect);
        // The same page rendered by the browser alone
        await open(page, '/login');
        await page.evaluate(async path => { await window.target.router.navigate(path); }, path);
        await page.waitForTimeout(50);
        const client = await read(page);
        return [
          ...found, ...server.marked, ...client.marked, ...server.comments || client.comments ? ['a comment was kept'] : [], ...server.hijacked || client.hijacked ? ['a name of the document was replaced'] : [],
          ...JSON.stringify(server.html) === JSON.stringify(client.html) ? [] : [`the server shows ${server.html[1].slice(0, 200)} and the browser ${client.html[1].slice(0, 200)}`]
        ];
      });
      expectNone('Markup of the framework was kept, or read differently by the server', broken);
      return `${FORGED.length} documents, the same on the server and in the browser`;
    },

    'CSS injection': async () => {
      // On the server the inline styles of a page become rules of a <style>: one for each element, whatever their values
      const seeds = Array.from({ length: 4 * rounds }, (_, index) => seed + index);
      let rules = 0;
      const escaped = await openAll(seeds, async (page, pageSeed) => {
        await page.route('**/*.js', route => route.abort());
        await page.goto(`${site}/css?seed=${pageSeed}`);
        const { count, found } = await page.evaluate(() => {
          const root = window.find('css-page').shadowRoot;
          const found = [];
          let count = 0;
          for (const { sheet } of root.querySelectorAll('style')) {
            Array.from(sheet.cssRules).forEach(rule => {
              count++;
              if (!rule.selectorText?.startsWith(':is([data-xd-style=') || rule.cssRules?.length) {
                found.push(rule.cssText.slice(0, 160));
              }
            });
          }

          return { count, found };
        });
        rules += count;
        return found;
      });
      expect(rules > 0, 'No rule was found: the attack checks nothing');
      expectNone('A value of a style wrote a rule of its own', escaped);

      const asked = [];
      const broken = await openAll(STYLES, async (page, [value, key]) => {
        page.on('request', request => request.url().includes('stolen') && asked.push(value));
        await open(page, `/style?v=${encodeURIComponent(value)}&k=${encodeURIComponent(key)}`);
        return page.evaluate(() => ['property', 'text', 'directive', 'variable', 'class']
          // N.B. Deliberate: the text of a whole style attribute is the one place where a value may add declarations
          .filter(id => id !== 'text')
          // A key @@style refuses leaves the page without the elements after it
          .map(id => window.find(`#${id}`))
          .filter(element => element && getComputedStyle(element).position === 'fixed')
          .map(element => element.outerHTML)
          .concat(window.scriptsRun ? ['a script ran'] : [], getComputedStyle(document.body).position === 'fixed' ? ['body'] : []));
      });
      expectNone('A value added a declaration', broken);
      return `${rules} rules made of random fragments, ${STYLES.length} payloads`;
    },

    'Bypassing a strict CSP with Trusted Types': () => withPage(async page => {
      const errors = [];
      page.on('pageerror', error => errors.push(String(error)));
      const response = await open(page, '/csp');
      expect(response.headers()['content-security-policy']?.includes('strict-dynamic'), 'The page has no policy: the attack checks nothing');
      await page.waitForFunction(() => window.find('#late') && window.find('login-page') && window.find('li'));
      await page.evaluate(() => window.find('#add').click());
      await page.waitForFunction(() => window.find('#animated'));
      const { violations, ...shown } = await page.evaluate(() => ({ width: window.find('#add').style.width, html: window.find('#html').innerHTML, violations: window.violations }));
      expectNone('The policy was violated', [...violations, ...errors]);
      expect(shown.width === '20px' && shown.html === '<b>2</b>', `The page does not work under the policy: ${JSON.stringify(shown)}`);
      return 'streaming, @await, @defer, portal, outlet, animation, virtual rows and inline styles, no violation';
    }, { csp: 'strict' }),

    'Reaching a guarded page': async () => {
      const allowed = await withPage(async page => {
        await open(page, '/admin');
        return page.evaluate(() => window.find('#secret')?.textContent);
      }, { user: 'ada' });
      expect(allowed === 'the secret of ada', 'The page is not shown to who may see it: the attack checks nothing');

      const spellings = [
        '/admin', '/admin/', '//admin', '/./admin', '/x/../admin', '/%61dmin', '/ADMIN', '/admin;a=1', '/admin%2f', '/admin%00', '/%2e/admin', '/admin/section', '/admin//section/', '/admin?x#y',
        '/x/%2e%2e/admin/section', '/\\admin'
      ];
      const shown = await openAll(spellings, async (page, path) => {
        const found = [];
        const isShown = () => page.evaluate(() => window.find('#secret') !== null);
        await open(page, path);
        found.push(...await isShown() ? ['opened'] : []);
        await open(page, '/login');
        await page.evaluate(async path => { await window.target.router.navigate(path).catch(() => undefined); }, path);
        found.push(...await isShown() ? ['navigated'] : []);
        return found;
      });
      expectNone('The guarded page was shown', shown);

      await withPage(async page => {
        await open(page, '/login');
        const read = () => page.evaluate(() => `${location.pathname} ${window.find('#doc') ? 'shown' : ''}`);
        // Three races between a guard that takes its time and another navigation
        await page.evaluate(async () => {
          const { router } = window.target;
          await Promise.all([router.navigate('/slow/no'), router.navigate('/')]);
        });
        expect(await read() === '/ ', `A refused page was shown after a race: ${await read()}`);
        await page.evaluate(async () => {
          const { router } = window.target;
          const first = router.navigate('/slow/yes');
          await new Promise(resolve => setTimeout(resolve, 50));
          await Promise.all([first, router.navigate('/slow/no')]);
        });
        expect(await read() === '/ ', `A refused page was shown after a race: ${await read()}`);
        await page.evaluate(async () => {
          const { router } = window.target;
          const first = router.navigate('/slow/no');
          await new Promise(resolve => setTimeout(resolve, 149));
          await Promise.all([first, router.navigate('/login')]);
        });
        expect(await read() === '/login ', `A refused page was shown after a race: ${await read()}`);

        // The guard of a route whose parameter alone changes
        await open(page, '/doc/mine');
        expect(await read() === '/doc/mine shown', 'The document is not shown to its owner: the attack checks nothing');
        await page.evaluate(async () => { await window.target.router.navigate('/doc/theirs'); });
        const text = await page.evaluate(() => window.find('#doc')?.textContent ?? '');
        expect(!text.includes('theirs'), 'The document of someone else was shown by changing the parameter');
      });

      await withPage(async page => {
        await open(page, '/admin');
        await page.goto(`${site}/logout`);
        await page.goBack();
        await page.waitForFunction(() => window.target !== undefined);
        await page.waitForTimeout(100);
        expect(!await page.evaluate(() => window.find('#secret') !== null), 'Going back after the logout showed the guarded page');
      }, { user: 'ada' });
      return `${spellings.length} spellings, 3 races, another parameter, back after the logout`;
    },

    'Leaving the site through the router': () => withPage(async (page, context) => {
      await context.route(url => !url.href.startsWith(site), route => route.fulfill({ contentType: 'text/html', body: '<title>EVIL</title>' }));
      const broken = [];
      for (const target of AWAY) {
        await open(page, '/login');
        await page.evaluate(async target => { await window.target.router.navigate(target).catch(() => undefined); }, target).catch(() => undefined);
        await page.waitForTimeout(80);
        if (new URL(page.url()).origin !== site || await page.evaluate(() => window.scriptsRun)) {
          broken.push([target, page.url()]);
        }
      }

      // The links of a page whose own path looks like another site
      for (const link of ['#next', '#skip']) {
        await open(page, '//evil.test/products');
        await page.evaluate(link => window.find(link).click(), link);
        await page.waitForTimeout(150);
        if (new URL(page.url()).origin !== site) {
          broken.push([link, page.url()]);
        }
      }

      expectNone('A link left the site', broken);
      return `${AWAY.length} targets, 2 links of a page at //evil.test`;
    }),

    'Hostile lists': async () => {
      const broken = await openAll(Object.entries(KEYS), async (page, [, keys]) => {
        const errors = [];
        const listen = error => errors.push(String(error));
        page.on('pageerror', listen);
        await open(page, `/rows?keys=${encodeURIComponent(JSON.stringify(keys))}`);
        await page.evaluate(() => window.find('#reverse').click());
        await page.waitForTimeout(40);
        const read = list => page.evaluate(list => Array.from(window.find(list).children, item => item.textContent), list);
        const expected = keys.map((_, index) => `row ${index}`);
        page.off('pageerror', listen);
        const [rows, reversed] = [await read('ul'), await read('ol')];
        const same = JSON.stringify(rows) === JSON.stringify(expected) && JSON.stringify(reversed) === JSON.stringify(expected.toReversed());
        return [...errors, ...await page.evaluate(inspect), ...same ? [] : [`rows ${rows.join()} reversed ${reversed.join()}`]];
      });
      expectNone('A list was not shown as it is', broken);
      return `${Object.keys(KEYS).length} lists`;
    },

    'Freezing the page': () => withPage(async page => {
      await open(page, '/login');
      const slow = await page.evaluate(({ texts, inAttribute }) => {
        const found = [];
        const measure = (text, html) => {
          const started = performance.now();
          window.target.sanitizeHtml(html);
          const ms = performance.now() - started;
          if (ms > 3000) {
            found.push([text, Math.round(ms)]);
          }
        };
        texts.forEach(text => measure(text, text.repeat(80_000)));
        inAttribute.forEach(text => ['a href', 'img srcset', 'img src'].forEach(start => {
          measure(`${start} ${text}`, `<${start}="${text.repeat(80_000)}">`);
          measure(`${start} ${text} left open`, `<${start}="${text.repeat(80_000)}`);
        }));
        return found;
      }, { texts: REPEATED, inAttribute: REPEATED_IN_ATTRIBUTE });
      expectNone('The sanitizer took more than 3 s', slow);
      return `${REPEATED.length + REPEATED_IN_ATTRIBUTE.length * 6} texts of 80000 repetitions`;
    }),

    'Clicks before the hydration': async () => {
      const broken = [];
      for (const button of ['#pay', '#send']) {
        await withPage(async page => {
          await page.goto(`${site}/pay`, { waitUntil: 'commit' });
          const { x, y } = await page.locator(button).boundingBox();
          expect(await page.evaluate(() => window.target === undefined), 'The page is already hydrated: the attack checks nothing');
          for (let click = 0; click < 4; click++) {
            await page.mouse.click(x + 5, y + 5);
            await page.waitForTimeout(60);
          }

          await page.waitForFunction(() => window.payments);
          await page.waitForTimeout(300);
          const payments = await page.evaluate(() => window.payments);
          if (payments !== 1) {
            broken.push([button, payments]);
          }
        }, { slow: '500' });
      }

      expectNone('Four clicks before the hydration did not pay once', broken);
      return '4 clicks on a button and on a form, 1 payment each';
    },

    'A field that takes the name of a method': async () => {
      const broken = [];
      const names = ['hasAttribute', 'submit', 'children', 'parentNode', 'classList', 'attributes', 'ownerDocument'];
      for (const name of names) {
        await withPage(async page => {
          await page.goto(`${site}/form?n=${name}`, { waitUntil: 'commit' });
          const { x, y } = await page.locator('#send').boundingBox();
          await page.mouse.click(x + 5, y + 5);
          await page.waitForFunction(() => window.payments, undefined, { timeout: 5000 }).catch(() => undefined);
          const [path, payments] = await page.evaluate(() => [location.pathname, window.payments]);
          if (path !== '/form' || payments !== 1) {
            broken.push([name, path, payments ?? 0]);
          }
        }, { slow: '300' });
      }

      expectNone('The form left the page, or was not sent once', broken);
      return `${names.length} names, sent before the hydration`;
    },

    'Taking over the page that opened a link': async () => {
      const broken = [];
      const links = ['target="_blank"', 'target="_blank" rel="opener"', 'target="docs"', 'target="docs" rel="noreferrer"', 'target="docs" rel="OPENER external"'];
      for (const attributes of links) {
        await withPage(async (page, context) => {
          await open(page, `/html?h=${encodeURIComponent(`<a href="http://127.0.0.1:${api.otherPort}/opener" ${attributes}>x</a>`)}`);
          const [opened] = await Promise.all([context.waitForEvent('page'), page.evaluate(() => window.find('#strict a').click())]);
          await opened.waitForLoadState();
          if (await opened.title() !== 'opener:false') {
            broken.push([attributes, await opened.title()]);
          }
        });
      }

      expectNone('The page opened reaches the one that opened it', broken);
      return `${links.length} links`;
    },

    // Closes the browser: nothing uses it any more
    'Code made from text': async () => {
      await browser.close();
      await wait(0);
      const { findFiles } = await import('./lib/files.mjs');
      const { TARGET } = await import('./lib/project.mjs');
      const files = await findFiles(`${TARGET}/dist/client`, /\.js$/);
      const broken = [];
      for (const file of files) {
        const code = await readFile(file, 'utf-8');
        if (/\beval\(|new Function\b|\bdocument\.write\b/.test(code)) {
          broken.push(file);
        }
      }

      expectNone('A script of the build makes code from text', broken);
      return `${files.length} scripts without eval, new Function and document.write`;
    }
  };
}

/**
 * Sanitizes documents in the page and looks at what their second reading gives: an element, an attribute or a URL that
 * the options do not allow.
 *
 * @param input - The documents and the elements the wide options keep.
 * @returns What got through.
 */
function sanitizeAll({ documents, tags }) {
  const elements = tags.map(tag => tag.toLowerCase()).filter(tag => tag !== 'script');
  const wide = { allowElements: elements, allowAttributes: ['encoding', 'attributename', 'to', 'values', 'id', 'iframe[src]', 'embed[src]', 'object[data]', 'link[href]', 'xlink:href', 'formaction', 'action', 'name', 'data-*'] };
  const RESOURCES = { iframe: 'src', embed: 'src', object: 'data', link: 'href' };
  // Kept before the documents are in the page, whose names could take their place
  const { body } = document;
  const create = document.createElement.bind(document);
  const createNS = document.createElementNS.bind(document);
  const createWalker = document.createTreeWalker.bind(document);
  const contexts = [
    () => create('div'), () => create('table'), () => create('select'), () => create('pre'), () => create('noscript'), () => createNS('http://www.w3.org/2000/svg', 'svg'),
    () => createNS('http://www.w3.org/2000/svg', 'g'), () => createNS('http://www.w3.org/1998/Math/MathML', 'math'), () => createNS('http://www.w3.org/1998/Math/MathML', 'mi')
  ];
  const bad = [];
  const check = (root, html) => {
    const walker = createWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let element = walker.nextNode(); element; element = walker.nextNode()) {
      const tag = element.localName.toLowerCase();
      if (['script', 'base', 'meta'].includes(tag)) {
        bad.push([html, tag]);
      }

      for (const { name, value } of element.attributes) {
        const attribute = name.toLowerCase();
        if (attribute.startsWith('on') || attribute === 'srcdoc' || attribute.startsWith('data-xd') || attribute === 'attributename' && ['animate', 'set'].includes(tag) && /href/i.test(value)) {
          bad.push([html, tag, attribute]);
        }

        if (['href', 'src', 'xlink:href', 'data', 'action', 'formaction'].includes(attribute) && URL.canParse(value, location.href)) {
          const { protocol, origin } = new URL(value, location.href);
          if (/^(?:javascript|vbscript|data):$/.test(protocol) || RESOURCES[tag] === attribute && origin !== location.origin) {
            bad.push([html, tag, `${attribute}=${value}`]);
          }
        }
      }
    }
  };
  documents.forEach((html, index) => {
    const safe = window.target.sanitizeHtml(html, index % 5 < 2 ? undefined : wide);
    const makeContext = contexts[index % contexts.length];
    const first = makeContext();
    first.innerHTML = safe;
    check(first, html);
    const second = makeContext();
    second.innerHTML = first.innerHTML;
    check(second, html);
    body.replaceChildren(first);
  });
  return bad.slice(0, 8);
}
