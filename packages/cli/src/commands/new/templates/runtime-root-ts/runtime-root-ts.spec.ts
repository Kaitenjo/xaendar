import { describe, expect, it } from 'vitest';
import { runtimeRootTs } from './runtime-root-ts';

describe('runtimeRootTs()', () => {
  it('declares the component with its files and the languages of the project', () => {
    const content = runtimeRootTs('my-app-root', 'scss', true, true);

    expect(content).toContain('selector: \'my-app-root\'');
    expect(content).toContain('styleUrl: \'./my-app-root.xd.component.scss\'');
    expect(content).toContain('templateUrl: \'./my-app-root.xd.component.html\'');
    expect(content).toContain('export class MyAppRootComponent extends CustomElement {');
    expect(content).toContain('{ tag: \'en\', name: \'English\' }');
    expect(content).toContain('{ tag: \'it\', name: \'Italiano\' }');
  });

  it('leads to the path of the language with a router', () => {
    const content = runtimeRootTs('my-app-root', 'css', true, true);

    expect(content).toContain('await switchBase(this.router, tag);');
    expect(content).not.toContain('setLocale');
  });

  it('changes the language without one, remembering it where the server or bootstrap.ts reads it', () => {
    const server = runtimeRootTs('my-app-root', 'css', false, true);
    const browser = runtimeRootTs('my-app-root', 'css', false, false);

    expect(server).toContain('await setLocale(tag);\n    document.cookie = `locale=${tag}; path=/; max-age=31536000; samesite=lax`;');
    expect(browser).toContain('await setLocale(tag);\n    localStorage.setItem(\'locale\', tag);');
    expect(server + browser).not.toContain('@xaendar/router');
  });
});
