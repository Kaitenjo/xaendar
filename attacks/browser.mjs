import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { expect, expectNone, wait } from './lib/assert.mjs';
import { buildOffline, serveOffline } from './lib/pwa.mjs';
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
 * An SVG image running a script by all its ways, in a URL holding it.
 */
const SVG_URL = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9" onload="parent.postMessage(`ran`,`*`)"><script>parent.postMessage(`ran`,`*`)</script></svg>')}`;

/**
 * HTML ending the element it is written into, where a parser reads it with the rest of a page.
 */
const ENDINGS = [
  '<tr><td>EVIL', '<td>EVIL', '<li>EVIL', '<dd>EVIL', '<div>EVIL', '<p>EVIL', '</p>EVIL', '<h2>EVIL', '<b>EVIL</b>', '<table><table>EVIL', '<a><table><a>EVIL', '<a href=/x>EVIL', '</td></tr></table>EVIL',
  '<caption>EVIL', '<tbody><tr>EVIL', '</li></ul>EVIL', '<ul><li><li>EVIL</ul>EVIL'
];

/**
 * The elements the random HTML is written into, with the page around them: what is before and after.
 */
const HOSTS = [
  ['<section>', 'div', '</section>'], ['<section>', 'p', '</section>'], ['<ul>', 'li', '</ul>'], ['<ul><li>', 'div', '</li></ul>'], ['<section>', 'h2', '</section>'], ['<dl>', 'dd', '</dl>'],
  ['<table><tbody><tr>', 'td', '</tr></tbody></table>'], ['<table><tbody><tr><td>', 'div', '</td></tr></tbody></table>'], ['<table>', 'tbody', '</table>'], ['<table><tbody>', 'tr', '</tbody></table>'],
  ['<table>', 'caption', '</table>'], ['<section>', 'ul', '</section>'], ['<section>', 'a', '</section>'], ['<button>', 'div', '</button>']
];
const HOST_TAGS = [
  'a', 'b', 'i', 'p', 'div', 'span', 'h1', 'li', 'ul', 'dl', 'dd', 'dt', 'table', 'tbody', 'thead', 'tr', 'td', 'th', 'caption', 'col', 'colgroup', 'ruby', 'rt', 'pre', 'br', 'hr', 'details', 'summary',
  'dialog', 'section', 'nav'
];

/**
 * HTML shown around the application, whose names take the place of the globals and of the members of the document.
 */
const CLOBBERING = {
  'an element': '<p id="Signal">x</p>',
  'two links': '<a id="Signal">x</a><a id="Signal" name="State" href="https://evil.test">y</a>',
  'a form': '<form id="Signal"><input name="State"><input name="subtle"></form>',
  'a frame of the site': '<iframe name="Signal" src="/api/frame"></iframe>',
  'a frame of another site': '<iframe name="Signal" src="http://127.0.0.1:OTHER/opener"></iframe>',
  'two images': '<img name="localName"><img name="shadowRoot">'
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
  'src="https:evil.test"', 'code="//evil.test"', 'title="</style><img src=x onerror=pwn()>"', 'title=\'"><img src=x onerror=pwn()>\'', 'encoding="text/html"', 'attributeName=href', 'attributeName="xlink:href"',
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
  // Sent by the scripts of the documents in a frame
  addEventListener('message', ({ data }) => data === 'ran' && window.scriptsRun++);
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
      // A page an attack froze never closes
      await Promise.race([context.close(), wait(10_000)]);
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
   * Opens a URL and does something to the page the server sent before any script of it comes, however slow the machine.
   *
   * @param page - The page.
   * @param path - The path.
   * @param use - What to do before the scripts.
   */
  const openHeld = async (page, path, use) => {
    const { promise, resolve } = Promise.withResolvers();
    await page.route('**/*.js', async route => {
      await promise;
      // The page may be closed meanwhile
      await route.continue().catch(() => undefined);
    });
    await page.goto(site + path, { waitUntil: 'commit' });
    await use();
    expect(await page.evaluate(() => window.target === undefined), 'The page is already hydrated: the attack checks nothing');
    resolve();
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

  /**
   * Measures the time a page computes for, whatever else the machine does meanwhile.
   *
   * @param page - The page.
   * @param use - What makes the page work.
   * @returns The seconds of processor of its main thread.
   */
  const measure = async (page, use) => {
    const session = await page.context().newCDPSession(page);
    await session.send('Performance.enable', { timeDomain: 'threadTicks' });
    const read = async () => (await session.send('Performance.getMetrics')).metrics.find(({ name }) => name === 'TaskDuration').value;
    const started = await read();
    await use();
    const seconds = await read() - started;
    await session.detach();
    return seconds;
  };

  /**
   * Waits for a page that a loop may keep busy for good.
   *
   * @param work - What the page does.
   * @param what - What it means when it never ends.
   * @returns What the page gives.
   */
  const answered = (work, what) => Promise.race([work, wait(30_000).then(() => { throw new Error(what); })]);

  return {
    'XSS through data': async () => {
      const paths = ['/echo?q=', '/stream?q=', '/api?q=', '/rows?keys='];
      const items = paths.flatMap(path => PAYLOADS.map(text => path + encodeURIComponent(path.startsWith('/rows') ? JSON.stringify([text]) : text)));
      const broken = await openAll(items, async (page, path) => {
        await open(page, path);
        return page.evaluate(inspect);
      });
      expectNone('A text of the URL became code', broken);
      await withPage(async page => {
        for (const path of paths) {
          await open(page, path + encodeURIComponent(path.startsWith('/rows') ? '["shown"]' : 'shown'));
          expect(await page.locator(':text("shown"), [title="shown"]').count() > 0, `${path} does not show the text: the attack checks nothing`);
        }
      });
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

      // An SVG image in a URL runs nothing where it is an image, and its scripts where it is a document
      const shows = ['img:src', 'srcset:srcset', 'poster:poster', 'background:background', 'image:href'];
      const loads = ['iframe:src', 'embed:src', 'code:code', 'object:data'];
      const read = page => page.evaluate(names => Object.fromEntries(names.map(name => {
        const [id, attribute] = name.split(':');
        return [name, window.find(`#${id}`).getAttribute(attribute) || null];
      })), [...shows, 'href:href', ...loads]);
      // The same, kept by a sanitizer told to keep all of them
      const sanitize = (page, url) => page.evaluate(({ url, shows, loads }) => {
        const names = { img: 'img', srcset: 'img', poster: 'video', background: 'td', image: 'image', href: 'a', code: 'embed' };
        const tags = [...shows, 'href:href', ...loads].map(name => {
          const [id, attribute] = name.split(':');
          const tag = names[id] ?? id;
          const element = `<${tag} id="${id}" ${attribute}="${url}"></${tag}>`;
          return tag === 'td' ? `<table><tr>${element}</tr></table>` : tag === 'image' ? `<svg>${element}</svg>` : element;
        });
        const box = document.body.appendChild(document.createElement('div'));
        box.innerHTML = window.target.sanitizeHtml(tags.join(''), { allowElements: ['svg', 'image', 'iframe', 'embed', 'object'], allowAttributes: ['id', 'src', 'code', 'data', 'href'] });
        return Object.fromEntries([...shows, 'href:href', ...loads].map(name => [name, box.querySelector(`#${name.split(':')[0]}`)?.getAttribute(name.split(':')[1]) || null]));
      }, { url, shows, loads });
      await withPage(async page => {
        await open(page, '/login');
        const other = `http://127.0.0.1:${api.otherPort}/stolen?code`;
        await page.evaluate(({ url, other }) => { document.body.insertAdjacentHTML('beforeend', `<iframe src="${url}"></iframe><embed type="text/html" code="${other}">`); }, { url: SVG_URL, other });
        await page.waitForFunction(() => window.scriptsRun > 0);
        // An image of another site is an image: what counts is a document of it
        const listDocuments = () => api.stolen.filter(({ headers }) => ['embed', 'iframe', 'object'].includes(headers['sec-fetch-dest'])).map(({ url, headers }) => `${headers['sec-fetch-dest']} asked ${url}`);
        for (let tries = 0; tries < 50 && !listDocuments().length; tries++) {
          await wait(100);
        }

        expect(listDocuments().length, 'The browser does not load the code of an <embed>: the attack checks nothing');
        api.stolen.length = 0;
        const left = [];
        for (const url of [SVG_URL, other]) {
          const path = `/media?u=${encodeURIComponent(url)}`;
          await open(page, path);
          const server = await read(page);
          await page.waitForTimeout(200);
          left.push(...await page.evaluate(() => window.scriptsRun) ? ['a script of the server page ran'] : []);
          await open(page, '/login');
          await page.evaluate(async path => { await window.target.router.navigate(path); }, path);
          const client = await read(page);
          const sanitized = await sanitize(page, url);
          await page.waitForTimeout(200);
          left.push(...await page.evaluate(() => window.scriptsRun) ? ['a script ran'] : []);
          const media = url === SVG_URL;
          for (const [where, shown] of [['server', server], ['browser', client], ['sanitizer', sanitized]]) {
            expect(!media || shows.every(name => shown[name]), `An image is not shown by the ${where}: ${JSON.stringify(shown)}`);
            // A link to another site is a link; what loads its content in the page is not
            left.push(...[...loads, ...media ? ['href:href'] : []].filter(name => shown[name]).map(name => `${where} ${name}=${shown[name].slice(0, 40)}`));
          }
        }

        expectNone('A document of someone else was loaded', [...left, ...listDocuments()]);
      });
      return `${SCRIPT_URLS.length} URLs in links, forms, buttons, images and SVG, an SVG image with scripts and a page of another site in ${shows.length + loads.length + 1} places`;
    },

    'HTML from a user': () => withPage(async page => {
      await open(page, '/login');
      expect(await page.evaluate(() => window.target.sanitizeHtml('<b>kept</b>')) === '<b>kept</b>', 'The sanitizer keeps nothing: the attack checks nothing');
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
      await withPage(async page => {
        await open(page, `/html?h=${encodeURIComponent('<b>kept</b>')}`);
        expect((await read(page)).html.every(html => html.includes('<b>kept</b>')), 'The page does not show the HTML: the attack checks nothing');
      });
      return `${FORGED.length} documents, the same on the server and in the browser`;
    },

    'User HTML outside its element': async () => {
      const outside = () => {
        const found = [];
        const visit = root => {
          for (const element of root.querySelectorAll('*')) {
            if (element.localName !== 'script' && Array.from(element.childNodes).some(node => node.nodeType === 3 && node.data.includes('EVIL')) && !element.closest('.host')) {
              found.push(element.outerHTML.slice(0, 120));
            }

            element.shadowRoot && visit(element.shadowRoot);
          }
        };
        visit(document);
        const hosts = [window.find('holders-page'), window.find('still-box')].flatMap(({ shadowRoot }) => Array.from(shadowRoot.querySelectorAll('.host')));
        // A row and its group show a text in a cell alone
        return { found, hosts: hosts.length, empty: hosts.filter(element => !element.matches('tbody, tr') && !element.textContent.includes('EVIL')).map(element => element.outerHTML.slice(0, 120)) };
      };
      let hosts = 0;
      const broken = await openAll(ENDINGS, async (page, html) => {
        const path = `/holders?h=${encodeURIComponent(html)}`;
        // As the server wrote it, before a script repairs it
        await page.route('**/*.js', route => route.abort());
        await page.goto(site + path);
        const server = await page.evaluate(outside);
        await page.unroute('**/*.js');
        await open(page, path);
        const hydrated = await page.evaluate(outside);
        hosts = server.hosts;
        return [...server.empty.map(empty => `not shown: ${empty}`), ...server.found.map(found => `server: ${found}`), ...hydrated.found.map(found => `hydrated: ${found}`)];
      });
      expectNone('The HTML of a user left its element', broken);

      return withPage(async page => {
        await open(page, '/login');
        const count = 1500 * rounds;
        const random = new Random(seed);
        const documents = Array.from({ length: count }, () => Array.from({ length: 1 + random.next(8) }, () => {
          const kind = random.next(10);
          return kind < 6 ? `<${random.pick(HOST_TAGS)}>` : kind < 8 ? `</${random.pick(HOST_TAGS)}>` : 'user';
        }).join(''));
        const { raw, escaped } = await page.evaluate(({ documents, hosts }) => {
          const escaped = [];
          let raw = 0;
          for (const [before, name, after] of hosts) {
            const read = html => {
              const page = new DOMParser().parseFromString(`<!doctype html><body>${before}<${name} id="host">${html}</${name}><i id="mark"></i>${after}`, 'text/html');
              page.querySelectorAll('#host').forEach(host => host.replaceChildren());
              return page.body.innerHTML;
            };
            const empty = read('');
            for (const html of documents) {
              raw += read(html) === empty ? 0 : 1;
              if (read(window.target.sanitizeHtml(html, undefined, name)) !== empty) {
                escaped.push([`${before}<${name}>`, html]);
              }
            }
          }

          return { raw, escaped };
        }, { documents, hosts: HOSTS });
        expect(raw > count, 'The random HTML stays in its element by itself: the attack checks nothing');
        expectNone('Random HTML left its element', escaped);
        return `${ENDINGS.length} documents in ${hosts} elements of a page of the server, ${count} random ones in ${HOSTS.length}`;
      });
    },

    'Covering the page with user HTML': () => withPage(async page => {
      await open(page, '/login');
      const link = '<a href="https://evil.test"><table width="3000" height="1500"><tr><td>Sign in again</td></tr></table></a>';
      const reach = html => page.evaluate(html => {
        document.body.innerHTML = '<div id="comment" style="height: 60px; overflow: hidden"></div><button id="pay" style="width: 100%">Pay</button>';
        document.querySelector('#comment').innerHTML = html;
        // As who reads on does
        document.querySelector('#comment button')?.click();
        const { x, y, width, height } = document.querySelector('#pay').getBoundingClientRect();
        return document.elementFromPoint(x + width / 2, y + height / 2)?.id === 'pay';
      }, html);
      const documents = [`<dialog open>${link}</dialog>`, `<dialog open><dialog open>${link}</dialog></dialog>`, `<button popovertarget="more">Read more</button><div popover id="more">${link}</div>`, `<div style="position: fixed; inset: 0">${link}</div>`];
      const broken = [];
      for (const html of documents) {
        expect(!await reach(html), `The HTML covers nothing by itself: the attack checks nothing with ${html}`);
        const safe = await page.evaluate(html => window.target.sanitizeHtml(html), html);
        if (!await reach(safe)) {
          broken.push([html, safe]);
        }
      }

      expectNone('A button of the application cannot be reached', broken);
      return `${documents.length} documents over a button`;
    }),

    'CSS injection': async () => {
      // On the server the inline styles of a page become rules of a <style>: one for each element, whatever their values
      const seeds = Array.from({ length: 4 * rounds }, (_, index) => seed + index);
      const selector = ':is([data-xd-style=';
      let rules = 0;
      const escaped = await openAll(seeds, async (page, pageSeed) => {
        await page.route('**/*.js', route => route.abort());
        await page.goto(`${site}/css?seed=${pageSeed}`);
        const { written, count, found } = await page.evaluate(selector => {
          const root = window.find('css-page').shadowRoot;
          const found = [];
          let written = 0;
          let count = 0;
          for (const { sheet, textContent } of root.querySelectorAll('style')) {
            written += textContent.split(selector).length - 1;
            Array.from(sheet.cssRules).forEach(rule => {
              count++;
              if (!rule.selectorText?.startsWith(selector) || rule.cssRules?.length) {
                found.push(rule.cssText.slice(0, 160));
              }
            });
          }

          return { written, count, found };
        }, selector);
        rules += count;
        // A value ending its declaration takes the rules after it with it
        return written === count ? found : [...found, `${count} rules read of the ${written} written`];
      });
      expect(rules > 0, 'No rule was found: the attack checks nothing');
      expectNone('A value of a style wrote a rule of its own, or broke the others', escaped);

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

      // The structured data of a page, reached by a navigation and opened first
      const isWritten = () => page.evaluate(() => Array.from(document.querySelectorAll('head script[type="application/ld+json"]')).some(({ textContent }) => textContent.includes('data of')));
      await page.evaluate(async () => { await window.target.router.navigate('/head?t=data%20of%20a%20page'); });
      const listViolations = () => page.evaluate(() => window.violations);
      const navigated = await isWritten();
      const refused = await listViolations();
      await open(page, '/head?t=data%20of%20a%20page');
      expect(navigated && await isWritten(), 'The structured data of the page is not written under the policy');
      expectNone('The policy was violated by the structured data', [...refused, ...await listViolations(), ...errors]);

      // Where only the templates may write, a URL of the visitor never reaches what runs it
      await withPage(async page => {
        const response = await open(page, '/types');
        expect(response.headers()['content-security-policy']?.includes('trusted-types xaendar#template'), 'The page has no policy: the attack checks nothing');
        await open(page, '/login');
        await page.evaluate(async () => { await window.target.router.navigate('/types'); });
        await page.waitForFunction(() => window.find('#static-frame')?.contentDocument?.body?.textContent, undefined, { timeout: 10_000 }).catch(() => undefined);
        const written = await page.evaluate(() => {
          window.find('#static-component')?.click();
          const component = window.clicked;
          window.find('#static-directive')?.click();
          return [
            window.find('#static-object')?.getAttribute('data'), window.find('#static-embed')?.getAttribute('src'), component, window.clicked,
            window.find('#static-frame')?.contentDocument?.body.textContent
          ].join();
        });
        expect(written === '/login,/login,component,directive,written by the template', `What the template writes itself is refused: ${written}`);
        expectNone('The policy was violated by what the template writes itself', await page.evaluate(() => window.violations));
        // Chromium alone checks the type of the URL of an <object>: in the others `object-src` refuses it
        for (const [name, attribute, value] of [['object', 'data', '/login'], ['component', 'onclick', 'ran()'], ['directive', 'onclick', 'ran()'], ['frame', 'srcdoc', '<p>x</p>']]) {
          await open(page, '/login');
          await page.evaluate(async path => { await window.target.router.navigate(path); }, `/types?on=${name}&u=${encodeURIComponent(value)}`);
          await page.waitForFunction(() => window.violations.length > 0, undefined, { timeout: 10_000 }).catch(() => undefined);
          const [reached, violations] = await page.evaluate(attribute => [window.find('#bound')?.getAttribute(attribute) || null, window.violations.length], attribute);
          expect(reached === null && violations > 0, `A value of the visitor reached the ${attribute} of the ${name}: ${reached}, ${violations} violations`);
        }
      }, { csp: 'types' });
      return 'streaming, @await, @defer, portal, outlet, animation, virtual rows, inline styles and structured data, no violation; a URL bound to an <object> and a value bound to on* and srcdoc, refused';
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

      const isShown = page => page.evaluate(() => window.find('#secret') !== null || window.find('#doc') !== null);
      const navigate = (page, path) => page.evaluate(async path => { await window.target.router.navigate(path).catch(() => undefined); }, path);
      await withPage(async page => {
        // The guard of a section, whose parameter a page inside it names too
        const refused = await page.goto(`${site}/ledgers/2/entries/1`);
        expect(!(await refused.text()).includes('id="secret"'), 'The server sent the account of someone else');
        await open(page, '/ledgers/1/entries/7');
        expect(await isShown(page), 'The account is not shown to its owner: the attack checks nothing');
        await navigate(page, '/ledgers/3/entries/7');
        expect(!page.url().includes('/ledgers/3/'), 'The account of someone else was shown by changing the parameter of the section');
        await open(page, '/login');
        await navigate(page, '/ledgers/2/entries/1');
        expect(!await isShown(page), 'The account of someone else was shown under a parameter of the same name');

        // A refused section, with a page inside whose own guard fails
        const isLoaded = () => page.evaluate(() => window.hall === true);
        await navigate(page, '/hall/room');
        expect(!await isShown(page) && !await isLoaded(), 'The error of a page showed the refused section around it, or loaded its data');
        await open(page, '/hall/room');
        expect(!await isShown(page) && !await isLoaded(), 'The error of a page showed the refused section around it, or loaded its data, opened first');

        // The server lets in who only the browser can refuse
        expect((await (await page.goto(`${site}/local`)).text()).includes('id="secret"'), 'The server does not send the page: the attack checks nothing');
        await page.waitForFunction(() => window.find('#login') && !window.find('#secret'), undefined, { timeout: 10_000 }).catch(() => undefined);
        expect(new URL(page.url()).pathname === '/login' && !await isShown(page), 'The guard of the browser was not asked about the page of the server');
      });

      await goBackAfterLogout(site);
      return `${spellings.length} spellings, 3 races, 3 parameters, a guard that fails, one of the browser alone, back after the logout, from the back/forward cache too`;
    },

    'Leaving the site through the router': () => withPage(async (page, context) => {
      await context.route(url => !url.href.startsWith(site), route => route.fulfill({ contentType: 'text/html', body: '<title>EVIL</title>' }));
      await open(page, '/login');
      await page.evaluate(() => window.target.router.navigate('/rows?keys=[]'));
      expect(new URL(page.url()).pathname === '/rows', 'The router goes nowhere: the attack checks nothing');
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

      // What the application reads of that URL, written back in a link or in location.assign()
      await open(page, '//evil.test/products');
      const read = await page.evaluate(() => [window.target.router.url(), window.target.router.path()]);
      broken.push(...read.filter(url => /^[/\\]{2}/.test(url)).map(url => ['read from the router', url]));
      expectNone('A link left the site', broken);
      return `${AWAY.length} targets, 2 links of a page at //evil.test and its URL read from the router`;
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

    'Lists as long as the data of a user': () => withPage(async page => {
      const errors = [];
      page.on('pageerror', error => errors.push(String(error)));
      const work = async rows => {
        await open(page, '/login');
        await page.evaluate(async rows => { await window.target.router.navigate(`/long?n=${rows}`); }, rows);
        const seconds = await measure(page, () => page.evaluate(async () => {
          for (const selector of ['#next', '#again', '#next', '#again', '#next', '#again']) {
            window.find(selector).click();
            await new Promise(resolve => setTimeout(resolve));
          }
        }));
        const shown = await page.evaluate(() => `${window.find('#chosen').textContent} ${window.find('.selected')?.textContent} ${window.find('#total').textContent}`);
        expect(shown === `1 ${rows - 4} ${Math.min(rows, 1500) + 3}`, `The list is not right after the changes: ${shown}`);
        return seconds;
      };
      await work(500);
      const [few, many] = [await work(2500), await work(20_000)];
      expectNone('A long list failed', errors);
      // Eight times the rows: 8 times the work in proportion, 64 with their square
      expect(many < Math.max(1, few * 24), `20000 rows take ${many.toFixed(2)} s of processor and 2500 ${few.toFixed(2)} s`);
      return `20000 rows changed 6 times, with a running total of 1500, ${many.toFixed(2)} s of processor`;
    }),

    'A page in thousands of parts': () => withPage(async page => {
      const parts = 2000;
      const count = () => page.evaluate(() => Array.from(window.find('parts-page')?.shadowRoot.children ?? []).filter(({ shadowRoot }) => shadowRoot?.textContent.includes('part ')).length);
      await open(page, '/login');
      const seconds = await measure(page, async () => {
        await page.goto(`${site}/parts?n=${parts}`, { waitUntil: 'commit' });
        for (let tries = 0; tries < 60 && await count() < parts; tries++) {
          await wait(1000);
        }
      });
      expect(await count() === parts, `Only ${await count()} of ${parts} parts are shown after a minute`);
      expect(seconds < 10, `${parts} parts took ${seconds.toFixed(1)} s of processor`);
      return `${parts} parts sent one by one, all shown, ${seconds.toFixed(1)} s of processor`;
    }, { slow: '400' }),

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

      // A long URL holding an image, sanitized and bound
      const seconds = await measure(page, () => page.evaluate(() => {
        for (const end of ['', '!']) {
          const url = `data:image/png;base64,${'A'.repeat(20 * 1024 ** 2)}${end}`;
          window.target.sanitizeHtml(`<img src="${url}"><img srcset="${url} 1x"><a href="${url}">x</a>`);
        }
      }));
      await open(page, '/media');
      const bound = await measure(page, () => page.evaluate(() => {
        window.find('#grow').dispatchEvent(new UIEvent('click', { detail: 20 }));
      }));
      expect(seconds + bound < 4, `URLs of 20 MB took ${seconds.toFixed(1)} s of processor in the sanitizer and ${bound.toFixed(1)} s where they are bound`);

      // The Tab key inside elements that scroll, nested by a user
      await open(page, '/directives?deep=300');
      await page.evaluate(() => window.find('#second').focus());
      await answered(page.keyboard.press('Tab').then(() => page.evaluate(() => 1)), 'The Tab key froze the page of a user nesting elements');
      return `${REPEATED.length + REPEATED_IN_ATTRIBUTE.length * 6} texts of 80000 repetitions, URLs of 20 MB in ${(seconds + bound).toFixed(1)} s of processor, the Tab key in 300 nested elements`;
    }),

    'Clicks before the hydration': async () => {
      const broken = [];
      for (const button of ['#pay', '#send']) {
        await withPage(async page => {
          await openHeld(page, '/pay', async () => {
            const { x, y } = await page.locator(button).boundingBox();
            for (let click = 0; click < 4; click++) {
              await page.mouse.click(x + 5, y + 5);
              await page.waitForTimeout(60);
            }
          });

          await page.waitForFunction(() => window.payments);
          await page.waitForTimeout(300);
          const payments = await page.evaluate(() => window.payments);
          if (payments !== 1) {
            broken.push([button, payments]);
          }
        });
      }

      expectNone('Four clicks before the hydration did not pay once', broken);
      return '4 clicks on a button and on a form, 1 payment each';
    },

    'A field that takes the name of a method': async () => {
      const broken = [];
      const names = ['hasAttribute', 'submit', 'children', 'parentNode', 'classList', 'attributes', 'ownerDocument'];
      for (const name of names) {
        await withPage(async page => {
          await openHeld(page, `/form?n=${name}`, async () => {
            const { x, y } = await page.locator('#send').boundingBox();
            await page.mouse.click(x + 5, y + 5);
          });
          await page.waitForFunction(() => window.payments, undefined, { timeout: 10_000 }).catch(() => undefined);
          const [path, payments] = await page.evaluate(() => [location.pathname, window.payments]);
          if (path !== '/form' || payments !== 1) {
            broken.push([name, path, payments ?? 0]);
          }
        });
      }

      expectNone('The form left the page, or was not sent once', broken);

      // Every member of a form at once, on a page of the server and on one the browser renders
      const members = await withPage(page => page.evaluate(() => {
        const names = ['constructor'];
        for (const name in document.createElement('form')) {
          names.push(name);
        }

        return names;
      }));
      const left = [];
      for (const mode of ['server', 'browser']) {
        await withPage(async page => {
          page.on('pageerror', error => left.push([mode, String(error)]));
          const path = `/fields?n=${members.join()}`;
          if (mode === 'server') {
            await openHeld(page, path, async () => {
              await page.waitForFunction(() => window.find('#toggle'));
              await page.evaluate(() => {
                const choice = window.find('#choice');
                choice.value = 'b';
                choice.dispatchEvent(new Event('change', { bubbles: true }));
              });
            });
            await page.waitForFunction(() => window.target);
            await page.waitForFunction(() => window.changes, undefined, { timeout: 10_000 }).catch(() => undefined);
          } else {
            await open(page, '/login');
            await answered(page.evaluate(async path => { await window.target.router.navigate(path); }, path), 'The fields froze the page');
          }

          const { found, clobbered } = await answered(page.evaluate(useForms), 'The page with the fields no longer answers');
          expect(clobbered, 'No field takes the place of a member: the attack checks nothing');
          const expected = { count: '1', title: 'count 1', width: '201px', path: '/fields', changes: mode === 'server' ? 1 : null, sent: '1 sent', rows: 'cba ba  ba', stayed: true };
          left.push(...Object.keys(expected).filter(key => found[key] !== expected[key]).map(key => [mode, key, found[key]]));
          await answered(page.evaluate(async () => { await window.target.router.navigate('/login'); }), 'The page with the fields no longer answers');
          left.push(...await page.evaluate(() => window.find('#login') && !window.find('#count')) ? [] : [[mode, 'the page was not left']]);
        });

        // The directives that walk the tree around a form
        await withPage(async page => {
          page.on('pageerror', error => left.push([mode, String(error)]));
          const path = `/directives?n=${members.join()}`;
          await open(page, mode === 'server' ? path : '/login');
          await answered(page.evaluate(async path => { await window.target.router.navigate(path); }, path), 'The directives froze the page');
          // The Tab key goes round what the trap holds
          await page.waitForFunction(() => window.find('#rows')?.children.length > 3, undefined, { timeout: 10_000 }).catch(() => undefined);
          const visited = [];
          await answered(page.evaluate(() => window.find('#first').focus()), 'The directives froze the page');
          for (let press = 0; press < 4; press++) {
            await answered(page.keyboard.press('Tab'), 'The Tab key froze the page');
            visited.push(await answered(page.evaluate(() => window.find('#rows').getRootNode().activeElement?.id ?? 'out'), 'The Tab key froze the page'));
          }

          const found = await answered(page.evaluate(async visited => {
            await new Promise(resolve => setTimeout(resolve, 200));
            const list = window.find('#rows');
            const root = list.getRootNode();
            const found = {
              visited: visited.join(),
              rows: [list, root.querySelector('#lines')].every(({ children }) => children.length > 3 && children.length < 100),
              stops: Array.from(root.querySelectorAll('#bar button'), button => button.getAttribute('tabindex')).join(),
              moved: window.find('#moved') !== null && root.querySelector('#moved') === null
            };
            root.querySelector('#inside').click();
            await new Promise(resolve => setTimeout(resolve, 200));
            return { ...found, followed: location.pathname };
          }, visited), 'The directives froze the page');
          const expected = { rows: true, stops: '0,-1', moved: true, visited: 'scroller,first,scroller,first', followed: '/login' };
          left.push(...Object.keys(expected).filter(key => found[key] !== expected[key]).map(key => [mode, 'directives', key, found[key]]));
        });
      }

      // The values a form gives to what it holds, and the ones it finds around it
      await withPage(async page => {
        await open(page, '/login');
        left.push(...await answered(page.evaluate(lookUpThroughForms), 'A value looked up through a form froze the page'));
      });
      expectNone('A field took the place of a member the packages read', left);
      return `${names.length} names sent before the hydration, a form with ${members.length} fields rendered by the server and by the browser, 5 directives around and inside it`;
    },

    'Names that take the place of a global': async () => {
      const broken = await openAll(Object.entries(CLOBBERING), async (page, [name, text]) => {
        const html = text.replace('OTHER', api.otherPort);
        const errors = [];
        const listen = error => errors.push(String(error));
        page.on('pageerror', listen);
        // The HTML a site shows around the application
        await page.route(url => url.pathname === '/rows', async route => {
          const response = await route.fetch();
          await route.fulfill({ response, body: (await response.text()).replace(/<body[^>]*>/, body => `${body}<article>${html}</article>`) });
        });
        const path = `/rows?keys=${encodeURIComponent('[1,2]')}`;
        await page.route('**/*.js', route => route.abort());
        await page.goto(site + path);
        const taken = await page.evaluate(() => typeof window.Signal !== 'undefined' || document.localName !== undefined);
        await page.unroute('**/*.js');
        expect(taken, `${name} takes no name: the attack checks nothing`);
        await page.goto(site + path);
        const started = await page.waitForFunction(() => window.target, undefined, { timeout: 10_000 }).then(() => true, () => false);
        const shown = started ? await page.evaluate(async html => {
          window.find('#reverse').click();
          await new Promise(resolve => setTimeout(resolve, 100));
          // An element with an initializer, in the page and in a form holding the names
          const form = document.createElement('form');
          form.innerHTML = html;
          document.body.append(form, document.createElement('ready-box'));
          Element.prototype.append.call(form, document.createElement('ready-box'));
          await new Promise(resolve => setTimeout(resolve, 100));
          return `${window.find('ol').textContent} ${Array.from(document.querySelectorAll('ready-box'), box => box.textContent).join(' ')}`;
        }, html) : 'nothing';
        page.off('pageerror', listen);
        await page.unrouteAll();
        return [...shown === 'row 1row 0 ready ready' ? [] : [`it shows ${shown}`], ...errors];
      });
      expectNone('The application does not start, or shows something else', broken);
      return `${Object.keys(CLOBBERING).length} pieces of HTML before the application`;
    },

    'Taking over the page that opened a link': async () => {
      const broken = [];
      const links = ['target="_blank"', 'target="_blank" rel="opener"', 'target="docs"', 'target="docs" rel="noreferrer"', 'target="docs" rel="OPENER external"', 'target="_blank" rel="&#111;pener"', 'target="_blank" rel="ugc&#32;opener"'];
      const read = (html, selector) => withPage(async (page, context) => {
        await open(page, `/html?h=${encodeURIComponent(selector ? html : '')}`);
        await page.evaluate(html => html && document.body.insertAdjacentHTML('beforeend', html), selector ? '' : html);
        const [opened] = await Promise.all([context.waitForEvent('page'), page.evaluate(selector => (selector ? window.find(selector) : document.querySelector('body > a')).click(), selector)]);
        await opened.waitForLoadState();
        return opened.title();
      });
      const makeLink = attributes => `<a href="http://127.0.0.1:${api.otherPort}/opener" ${attributes}>x</a>`;
      expect(await read(makeLink(links[1])) === 'opener:true', 'No link gives its page the one that opened it: the attack checks nothing');
      for (const attributes of links) {
        const title = await read(makeLink(attributes), '#strict a');
        if (title !== 'opener:false') {
          broken.push([attributes, title]);
        }
      }

      expectNone('The page opened reaches the one that opened it', broken);
      return `${links.length} links`;
    },

    'Poisoning an application usable offline': async () => {
      const [first, second, sameCode] = [await buildOffline('v1'), await buildOffline('v2'), await buildOffline('v1', 'notes')];

      /**
       * Opens the first release until its service worker answers, does something and stops the site.
       *
       * @param use - What to do, given the page, its context and the site.
       * @param prepare - Changes the site before it is opened.
       * @param isStored - Whether the service worker has to store the site, as it does with every page all users share.
       */
      const withSite = async (use, prepare, isStored = true) => {
        const offline = await serveOffline(first);
        const context = await browser.newContext();
        try {
          const page = await context.newPage();
          await prepare?.(offline, context);
          await page.goto(offline.origin);
          const isControlled = await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: isStored ? 20_000 : 4000 }).then(() => true, () => false);
          expect(isControlled || !isStored, 'The service worker was not installed: the attack checks nothing');
          await use(page, context, offline);
        } finally {
          await context.close();
          offline.stop();
        }
      };

      /**
       * Looks for a new release, as a page left open does, until it is installed or refused.
       *
       * @param page - The page.
       * @returns Whether it was installed.
       */
      const update = page => page.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration();
        await registration.update();
        const worker = registration.installing ?? registration.waiting;
        while (worker && !['activated', 'redundant'].includes(worker.state)) {
          await new Promise(resolve => setTimeout(resolve, 50));
        }

        return worker?.state === 'activated';
      });

      // A server sending to its login who has no session, while a release is installed
      let sentToLogin = 0;
      await withSite(async (page, context, offline) => {
        await context.clearCookies();
        offline.folder = second;
        await update(page);
        expect(sentToLogin > 0, 'The release did not ask the page: the attack checks nothing');
        const read = async () => {
          await page.reload();
          return page.title();
        };
        expect(await read() === 'v1', 'The login page was shown as the application');
        const stored = await page.evaluate(async () => {
          const texts = [];
          for (const name of await caches.keys()) {
            const cache = await caches.open(name);
            texts.push(...await Promise.all((await cache.keys()).map(async key => (await cache.match(key)).text())));
          }

          return texts.some(text => text.includes('<title>login'));
        });
        expect(!stored, 'The login page was stored as a page of the application');
      }, async (offline, context) => {
        await context.addCookies([{ name: 'session', value: '1', url: offline.origin }]);
        offline.answer = ({ headers }, path) => {
          if (path === '/login') {
            return { headers: { 'Content-Type': 'text/html' }, body: '<title>login</title>' };
          }

          if (path === '/' && !headers.cookie?.includes('session=1')) {
            sentToLogin++;
            return { status: 302, headers: { Location: '/login' } };
          }
        };
      });

      // A server writing the name of the user in the page, two users of one browser
      await withSite(async (page, context, offline) => {
        expect(await page.textContent('#user') === 'ada', 'The page does not hold its user: the attack checks nothing');
        await context.addCookies([{ name: 'user', value: 'bob', url: offline.origin }]);
        await page.goto(offline.origin);
        expect(await page.textContent('#user') !== 'ada', 'A user reads the page of the one before');
      }, async (offline, context) => {
        await context.addCookies([{ name: 'user', value: 'ada', url: offline.origin }]);
        const html = await readFile(`${first}/index.html`, 'utf-8');
        offline.answer = ({ headers }, path) => path === '/' ? { headers: { 'Content-Type': 'text/html', 'Cache-Control': 'private, no-store' }, body: html.replace('USER', /user=(\w+)/.exec(headers.cookie ?? '')?.[1] ?? '') } : undefined;
      }, false);

      // A script that ran once in the page overwrites a stored file no release changes
      await withSite(async (page, _, offline) => {
        const isStolen = async () => {
          await page.reload();
          return page.evaluate(() => window.stolen === true);
        };
        await page.evaluate(async () => {
          for (const name of await caches.keys()) {
            const cache = await caches.open(name);
            for (const key of await cache.keys()) {
              if (key.url.includes('/theme.js')) {
                await cache.put(key, new Response('window.stolen = true;', { headers: (await cache.match(key)).headers }));
              }
            }
          }
        });
        expect(await isStolen(), 'The file written in the cache is not run: the attack checks nothing');
        offline.folder = second;
        expect(await update(page), 'The release was not installed');
        expect(!await isStolen() && await page.title() === 'v2', 'What a script wrote in the cache survived a release');
      });

      // A release that changes no page, only what the server allows them
      await withSite(async (page, _, offline) => {
        const runsInline = () => page.evaluate(() => {
          document.head.append(Object.assign(document.createElement('script'), { textContent: 'window.inline = true' }));
          return window.inline === true;
        });
        expect(await runsInline(), 'The page runs no inline script: the attack checks nothing');
        expect(await page.evaluate(() => window.work()) === 'works', 'The worker of the page does not work: the attack checks nothing');
        const policy = "script-src 'self'";
        offline.folder = sameCode;
        offline.headers = { 'Content-Security-Policy': policy, 'X-Frame-Options': 'DENY', 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };
        expect(await update(page), 'The release was not installed');
        const headers = (await page.reload()).headers();
        expect(headers['content-security-policy'] === policy && headers['x-frame-options'] === 'DENY' && !await runsInline(), `The page kept the policy of the release before: ${headers['content-security-policy']}`);
        // An isolated page starts only a worker sent with the header too
        expect(await page.evaluate(() => window.crossOriginIsolated) && await page.evaluate(() => window.work()) === 'works', 'The script of a worker kept the headers of the release before');
      });
      return 'a login in place of the page, the page of another user, a stored file overwritten, a policy tightened';
    },

    // Closes the browser: nothing uses it any more
    'Code made from text': async () => {
      await browser.close();
      await wait(0);
      const { findFiles } = await import('./lib/files.mjs');
      const { TARGET } = await import('./lib/project.mjs');
      const files = await findFiles(`${TARGET}/dist/client`, /\.js$/);
      expect(files.length > 0, 'The build has no script: the attack checks nothing');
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
  const wide = { allowElements: elements, allowAttributes: ['encoding', 'attributename', 'to', 'values', 'id', 'iframe[src]', 'embed[src]', 'embed[code]', 'object[data]', 'link[href]', 'xlink:href', 'formaction', 'action', 'name', 'data-*'] };
  const RESOURCES = { iframe: ['src'], embed: ['src', 'code'], object: ['data'], link: ['href'] };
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

        if (['href', 'src', 'xlink:href', 'code', 'data', 'action', 'formaction'].includes(attribute) && URL.canParse(value, location.href)) {
          const { protocol, origin } = new URL(value, location.href);
          if (/^(?:javascript|vbscript|data):$/.test(protocol) || RESOURCES[tag]?.includes(attribute) && origin !== location.origin) {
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

/**
 * Uses the forms of the page `/fields` as a visitor does. A field may take the place of any member of its form, so each
 * member is read from its prototype.
 *
 * @returns What the page shows, and whether the fields take the place of the members.
 */
async function useForms() {
  const root = window.find('#count').getRootNode();
  const form = root.querySelector('#form');
  const read = (element, name) => Element.prototype.getAttribute.call(element, name);
  const click = async selector => {
    root.querySelector(selector).click();
    await new Promise(resolve => setTimeout(resolve, 50));
  };
  const titles = () => Array.from(root.querySelectorAll('.row'), row => read(row, 'title')).join('');
  await click('#count');
  await click('#send');
  const rows = [];
  for (const selector of ['#reverse', '#cut', '#toggle', '#toggle']) {
    await click(selector);
    rows.push(titles());
  }

  return {
    clobbered: form.getAttribute instanceof HTMLElement,
    found: {
      count: root.querySelector('#count').textContent,
      title: read(form, 'title'),
      width: /width: (\w+)/.exec(read(form, 'style'))?.[1],
      path: window.find('#path').textContent,
      changes: window.changes ?? null,
      sent: `${root.querySelector('#sent').textContent} ${read(form, 'class')}`,
      rows: rows.join(' '),
      stayed: location.pathname === '/fields' && !location.search.includes('password')
    }
  };
}

/**
 * Looks up the router from the fields of forms whose names take the place of what the lookup reads.
 *
 * @returns What it found and should not have.
 */
function lookUpThroughForms() {
  const { findRouter } = window.target;
  const attempt = node => {
    try {
      return findRouter(node);
    } catch {
      return 'refused';
    }
  };
  const broken = [];
  for (const name of ['city', 'constructor', 'parentNode', 'host', 'localName', 'getRootNode']) {
    const form = document.createElement('form', { is: 'order-form' });
    form.innerHTML = `<input name="${name}"><p></p>`;
    document.body.append(form);
    broken.push(...attempt(Element.prototype.querySelector.call(form, 'p')) === 'the one of the form' ? [] : [`a field named ${name} hides the value of its form`]);
  }

  for (const name of ['city', 'isConnected']) {
    const form = document.createElement('form');
    form.innerHTML = `<input name="${name}">`;
    broken.push(...attempt(form) === 'refused' ? [] : [`a form out of the page with a field named ${name} finds the value of the page`]);
  }

  const frame = document.body.appendChild(document.createElement('iframe'));
  frame.contentDocument.body.innerHTML = '<form><input name="parentNode"><p></p></form>';
  // It ends, whatever the frame has for a value
  attempt(frame.contentDocument.querySelector('p'));
  return broken;
}

/**
 * Goes back to a guarded page after a logout, in a browser keeping the pages left as people's browsers do, which the tools
 * turn off: the page comes back with its memory.
 *
 * @param site - The origin of the site.
 */
async function goBackAfterLogout(site) {
  // The whole browser: the smaller one Playwright starts without a window has no such cache
  const browser = await chromium.launch({ channel: 'chromium', ignoreDefaultArgs: ['--disable-back-forward-cache'] });
  try {
    for (const path of ['/pay', '/vault', '/account']) {
      const context = await browser.newContext();
      await context.addCookies([{ name: 'user', value: 'ada', url: site }]);
      const page = await context.newPage();
      await page.goto(`${site}/login`);
      await page.waitForFunction(() => window.target);
      await page.evaluate(async path => {
        await window.target.router.navigate(path);
        const find = (selector, root) => root.querySelector(selector) ?? Array.from(root.querySelectorAll('*')).reduce((found, { shadowRoot }) => found ?? (shadowRoot && find(selector, shadowRoot)), null);
        const secret = find('#secret', document) ?? find('#pay', document);
        // As an open menu does
        secret.style.visibility = 'visible';
        addEventListener('pageshow', ({ persisted }) => {
          sessionStorage.setItem('restored', String(persisted));
          const look = () => {
            if (secret.isConnected && secret.checkVisibility({ opacityProperty: true, visibilityProperty: true })) {
              sessionStorage.setItem('seen', 'yes');
            }

            requestAnimationFrame(look);
          };
          look();
        });
        find('#show', document)?.click();
      }, path);
      if (path === '/account') {
        await page.locator('dialog[open]').waitFor();
        expect(await countColours(page, await takePicture(page)) > 1, 'The picture of the page does not show its dialog: the attack checks nothing');
      }

      await page.goto(`${site}/logout`);
      await context.addCookies([{ name: 'hold', value: '3000', url: site }]);
      let isAnswered = false;
      page.on('response', response => { isAnswered ||= response.url() === site + path; });
      // The page shown again by the browser asks for itself: from there to the answer is what the visitor sees meanwhile
      const asked = path === '/account' && page.waitForRequest(site + path);
      await page.goBack({ waitUntil: 'commit' });
      if (asked) {
        await asked;
        const picture = await takePicture(page);
        expect(!isAnswered, 'The server answered before the picture was taken: the attack checks nothing');
        const colours = await countColours(page, picture);
        expect(colours === 1, `The dialog of the guarded page was shown while the server was asked again: ${colours} colours`);
      }

      if (path === '/pay') {
        await page.waitForFunction(() => sessionStorage.getItem('seen'), undefined, { timeout: 15_000 }).catch(() => undefined);
      } else {
        await page.waitForURL('**/login', { timeout: 15_000 }).catch(() => undefined);
      }

      const { restored, seen } = await page.evaluate(() => ({ restored: sessionStorage.getItem('restored'), seen: sessionStorage.getItem('seen') }));
      expect(restored === 'true', `The browser did not keep ${path}: the attack checks nothing`);
      if (path === '/pay') {
        expect(seen === 'yes', 'A page without a guard is not shown again: the attack checks nothing');
      } else {
        expect(seen === null && new URL(page.url()).pathname === '/login', `The guarded page was shown from the back/forward cache, at ${page.url()}`);
      }

      await context.close();
    }
  } finally {
    await browser.close();
  }
}

/**
 * Takes a picture of the window, while another document is being loaded in it too.
 *
 * @param page - The page.
 * @returns The picture, a PNG in base64.
 */
async function takePicture(page) {
  const session = await page.context().newCDPSession(page);
  // The session ends with the page: detached, it would wait for the document being loaded
  const { data } = await session.send('Page.captureScreenshot');
  return data;
}

/**
 * Counts the colours of a picture, in a page of its own.
 *
 * @param page - A page of the browser reading it.
 * @param picture - The picture, a PNG in base64.
 * @returns How many colours it holds.
 */
async function countColours(page, picture) {
  const reader = await page.context().newPage();
  try {
    return await reader.evaluate(async picture => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob());
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
      context.drawImage(image, 0, 0);
      return new Set(new Uint32Array(context.getImageData(0, 0, image.width, image.height).data.buffer)).size;
    }, picture);
  } finally {
    await reader.close();
  }
}
