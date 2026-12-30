import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findComponentFiles } from './component-files.utils';

let root: string;
const path = (relativePath: string) => join(root, relativePath);
const write = (...relativePaths: string[]) => relativePaths.forEach(relativePath => {
  mkdirSync(dirname(path(relativePath)), { recursive: true });
  writeFileSync(path(relativePath), '');
});
// A junction needs no right to create links on Windows
const link = (target: string, relativePath: string) => symlinkSync(path(target), path(relativePath), 'junction');
const find = async (folder = '', deep?: boolean) => (await findComponentFiles(path(folder), deep)).map(file => relative(root, file).split(sep).join('/')).sort();

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'xaendar-component-files-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('findComponentFiles()', () => {
  it('finds the component files of a folder and of its subfolders, or of the folder alone', async () => {
    write('app.xd.component.ts', 'src/ui/card.xd.component.ts', 'src/ui/card.xd.component.html', 'src/ui/card.ts');

    expect(await find()).toEqual(['app.xd.component.ts', 'src/ui/card.xd.component.ts']);
    expect(await find('', false)).toEqual(['app.xd.component.ts']);
  });

  it('leaves out node_modules, dist, what is hidden, a folder named as a component file and what is no folder', async () => {
    write('src/a.xd.component.ts', 'node_modules/lib/b.xd.component.ts', 'src/dist/c.xd.component.ts', '.cache/d.xd.component.ts', 'src/.e.xd.component.ts');
    mkdirSync(path('src/f.xd.component.ts'));

    expect(await find()).toEqual(['src/a.xd.component.ts']);
    expect(await find('src/a.xd.component.ts')).toEqual([]);
    expect(await find('missing')).toEqual([]);
  });

  it('ends with links to the folders above them, or to each other', async () => {
    write('src/a.xd.component.ts', 'examples/b.xd.component.ts', 'x/c.xd.component.ts', 'y/d.xd.component.ts');
    link('', 'examples/first');
    link('', 'examples/second');
    link('y', 'x/y');
    link('x', 'y/x');

    expect(await find()).toEqual(['examples/b.xd.component.ts', 'src/a.xd.component.ts', 'x/c.xd.component.ts', 'y/d.xd.component.ts']);
  });

  it('follows a link leading out of the folder, once, and one the folder itself is, leaving out a broken one', async () => {
    write('shared/ui/card.xd.component.ts', 'app/src/app.xd.component.ts');
    link('shared', 'app/src/shared');
    link('shared', 'app/src/shared-again');
    link('missing', 'app/src/broken');
    link('app', 'linked-app');

    expect(await find('app')).toEqual(['app/src/app.xd.component.ts', 'app/src/shared/ui/card.xd.component.ts']);
    expect(await find('linked-app/src')).toHaveLength(2);
    expect(await find('linked-app')).toContain('linked-app/src/app.xd.component.ts');
  });

  it.skipIf(process.platform === 'win32')('follows a link to a component file, leaving out a broken one', async () => {
    write('shared/card.xd.component.ts');
    mkdirSync(path('app'));
    symlinkSync(path('shared/card.xd.component.ts'), path('app/card.xd.component.ts'));
    symlinkSync(path('shared/missing.xd.component.ts'), path('app/missing.xd.component.ts'));

    expect(await find('app')).toEqual(['app/card.xd.component.ts']);
  });
});
