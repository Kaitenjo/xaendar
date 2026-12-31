import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFixtureProject } from '../../testing/fixture-project/fixture-project.utils';
import type { FixtureProject } from '../../types/fixture-project.type';
import { listModuleEntries } from './module-entries.utils';

let project: FixtureProject;

beforeAll(() => {
  project = createFixtureProject();
});

afterAll(() => {
  project.dispose();
});

describe('listModuleEntries', () => {
  it('lists the modules and the subdirectories of a directory, leaving out what cannot be imported', () => {
    project.write('lib/button.ts', '');
    project.write('lib/button.spec.ts', '');
    project.write('lib/button.test.ts', '');
    project.write('lib/types.d.ts', '');
    project.write('lib/common.cts', '');
    project.write('lib/esm.mts', '');
    project.write('lib/esm.d.mts', '');
    project.write('lib/esm.spec.mts', '');
    project.write('lib/view.tsx', '');
    project.write('lib/view.test.tsx', '');
    project.write('lib/readme.md', '');
    project.write('lib/ui/index.ts', '');
    project.write('lib/.hidden/index.ts', '');
    project.write('lib/node_modules/pkg/index.ts', '');

    expect(listModuleEntries(project.path('lib')).sort((first, second) => first.name.localeCompare(second.name))).toEqual([
      { name: 'button', isDirectory: false },
      { name: 'esm.mts', isDirectory: false },
      { name: 'ui/', isDirectory: true },
      { name: 'view.tsx', isDirectory: false }
    ]);
  });

  it('lists nothing for a directory that cannot be read', () => {
    expect(listModuleEntries(project.path('missing'))).toEqual([]);
  });
});
