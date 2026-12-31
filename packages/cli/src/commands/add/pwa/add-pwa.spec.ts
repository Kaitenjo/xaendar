import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installPackages } from '../../../utils/package-manager/package-manager.utils';
import { bootstrapTs } from '../../new/templates/bootstrap-ts/bootstrap-ts';
import { routedBootstrapTs } from '../../new/templates/routed-bootstrap-ts/routed-bootstrap-ts';
import { addCommand } from '../add.command';

vi.mock('../../new/structure/structure', () => ({ readCliVersion: () => '1.2.3' }));
vi.mock('../../../utils/package-manager/package-manager.utils', () => ({ findPackageManager: () => ({ manager: 'npm' }), installPackages: vi.fn(async () => true) }));

/** Temporary project the command runs in. */
let dir: string;
let cwd: string;
let log: string[];

function write(files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, dirname(path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}

const read = (path: string) => readFileSync(join(dir, path), 'utf-8');
const add = () => addCommand().parseAsync(['pwa'], { from: 'user' });

beforeEach(() => {
  cwd = process.cwd();
  dir = realpathSync(mkdtempSync(join(tmpdir(), 'xaendar-add-pwa-')));
  log = [];
  vi.spyOn(console, 'log').mockImplementation(message => void log.push(message));
  vi.spyOn(console, 'error').mockImplementation(message => void log.push(message));
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('process.exit');
  });
  write({
    'xaendar.json': '{ "name": "shop" }\n',
    'package.json': '{ "name": "shop", "dependencies": { "@xaendar/core": "^1.2.3", "zod": "^4.0.0" } }\n',
    'vite.config.mjs': "export default { root: 'src', publicDir: '../public' };",
    'src/bootstrap.ts': bootstrapTs('shop'),
    'node_modules/@xaendar/core/package.json': '{ "name": "@xaendar/core", "version": "1.2.3", "main": "core.js" }',
    'node_modules/@xaendar/core/core.js': ''
  });
  process.chdir(join(dir, 'src'));
});

afterEach(() => {
  process.chdir(cwd);
  process.exitCode = undefined;
  vi.restoreAllMocks();
  vi.mocked(installPackages).mockClear().mockResolvedValue(true);
  rmSync(dir, { recursive: true, force: true });
});

describe('xd add pwa', () => {
  it('writes the manifest, the module registering the worker and its import, and installs the packages it imports', async () => {
    await add();
    expect(JSON.parse(read('xaendar.json'))).toEqual({ name: 'shop', pwa: true });
    expect(JSON.parse(read('public/manifest.webmanifest'))).toMatchObject({ name: 'shop', start_url: '.', display: 'standalone' });
    expect(read('src/pwa.ts')).toContain('export const updates = registerServiceWorker();');
    expect(read('src/bootstrap.ts')).toBe("import './shop/shop.xd.component';\nimport './pwa';");
    expect(Object.entries(JSON.parse(read('package.json')).dependencies)).toEqual([['@xaendar/core', '1.2.3'], ['@xaendar/pwa', '1.2.3'], ['@xaendar/reactivity', '1.2.3'], ['zod', '^4.0.0']]);
    expect(installPackages).toHaveBeenCalledWith('npm', dir);
    expect(existsSync(join(dir, 'public/offline.html'))).toBe(false);
    // The packages the project has, asked for with a range, would change without the one added
    expect(log[0]).toBe('●  package.json now asks for exactly 1.2.3 of every package of Xaendar, so that they change together: xd update moves them.');
    expect(log[1]).toBe(`✔  Service worker and web app manifest added:\n   xaendar.json\n   ${join('public/manifest.webmanifest')}\n   ${join('src/pwa.ts')}\n   ${join('src/bootstrap.ts')}\n   package.json`);
    expect(log[2]).toContain('icon-192.png and icon-512.png, to public');
    expect(log[3]).toMatch(/The service worker runs in a build: xd build, then xd preview\.$/);
  });

  it('writes the offline page of a project rendering on the server', async () => {
    write({ 'xaendar.json': '{ "ssr": { "entry": "src/entry-server" } }', 'src/bootstrap.ts': routedBootstrapTs('shop') });
    await add();
    expect(JSON.parse(read('xaendar.json')).pwa).toEqual({ offline: 'offline.html' });
    expect(read('public/offline.html')).toContain('<title>shop: offline</title>');
    expect(read('src/bootstrap.ts')).toContain("import { routes } from './app.routes';\nimport './pwa';\n");
    // Built alone, it has no page for xd preview to serve
    expect(log.at(-1)).toMatch(/The service worker runs in a build: xd build, then npm run serve\.$/);
  });

  it.each([
    [
      'without semicolons, one following in a loop',
      "import './shop/shop.xd.component'\nimport { setup } from './setup'\n\nfor (let i = 0; i < 3; i++) {\n  setup(i)\n}\n",
      "import './shop/shop.xd.component'\nimport { setup } from './setup'\nimport './pwa'\n\nfor (let i = 0; i < 3; i++) {\n  setup(i)\n}\n"
    ],
    [
      'with double quotes, over several lines, a comment beside the last one',
      'import {\n  setup\n} from "./setup"; // The settings; first\n// import "./pwa";\nsetup(1);\n',
      'import {\n  setup\n} from "./setup"; // The settings; first\nimport "./pwa";\n// import "./pwa";\nsetup(1);\n'
    ],
    ['which imports it already when it is ready', "import './shop/shop.xd.component';\nawait import('./pwa');\n", "import './shop/shop.xd.component';\nawait import('./pwa');\n"]
  ])('writes the import after the ones of a module %s', async (_, before, after) => {
    write({ 'src/bootstrap.ts': before });
    await add();
    expect(read('src/bootstrap.ts')).toBe(after);
  });

  it('asks to import it by hand from a module without imports', async () => {
    write({ 'src/bootstrap.ts': "document.title = 'Shop';\n" });
    await add();
    expect(read('src/bootstrap.ts')).toBe("document.title = 'Shop';\n");
    expect(log.some(line => line.includes("Import './pwa' from the module starting the application"))).toBe(true);
  });

  it('leaves what the project has', async () => {
    write({
      'public/manifest.webmanifest': '{}', 'src/pwa.ts': 'export {};', 'src/bootstrap.ts': "import './pwa';\nimport './shop/shop.xd.component';",
      'package.json': '{ "dependencies": { "@xaendar/reactivity": "^1.0.0" }, "devDependencies": { "@xaendar/pwa": "^1.0.0" } }'
    });
    await add();
    expect([read('public/manifest.webmanifest'), read('src/pwa.ts')]).toEqual(['{}', 'export {};']);
    expect(read('src/bootstrap.ts').match(/pwa/g)).toHaveLength(1);
    expect(read('package.json')).toBe('{ "dependencies": { "@xaendar/reactivity": "^1.0.0" }, "devDependencies": { "@xaendar/pwa": "^1.0.0" } }');
    expect(installPackages).not.toHaveBeenCalled();
    expect(log[0]).toBe('✔  Service worker and web app manifest added:\n   xaendar.json');
  });

  it('tells what is left to do by hand', async () => {
    rmSync(join(dir, 'src/bootstrap.ts'));
    write({ 'vite.config.mjs': "export default { root: 'src', publicDir: false };", 'package.json': '{}' });
    vi.mocked(installPackages).mockResolvedValue(false);
    await add();
    expect(JSON.parse(read('src/public/manifest.webmanifest')).name).toBe('app');
    expect(log).toContain('✖  npm install failed: run it again to install @xaendar/pwa, @xaendar/reactivity.');
    expect(log.some(line => line.startsWith('●  Files written:\n   xaendar.json'))).toBe(true);
    expect(process.exitCode).toBe(1);
    expect(log.some(line => line.includes("Import './pwa' from the module starting the application"))).toBe(true);
    expect(JSON.parse(read('package.json')).dependencies).toEqual({ '@xaendar/pwa': '1.2.3', '@xaendar/reactivity': '1.2.3' });
  });

  it('writes nothing out of a project, nor in one having it already', async () => {
    write({ 'xaendar.json': '{ "pwa": { "remove": true } }' });
    await expect(add()).rejects.toThrow('process.exit');
    expect(log[0]).toBe(`✖  ${join(dir, 'xaendar.json')} has "pwa" already.`);
    rmSync(join(dir, 'xaendar.json'));
    await expect(add()).rejects.toThrow('process.exit');
    expect(log[1]).toBe('✖  No xaendar.json found: run xd add pwa inside a project.');
    expect(existsSync(join(dir, 'public'))).toBe(false);
  });
});
