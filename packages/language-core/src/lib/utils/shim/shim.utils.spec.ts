import type { TypeCheckResult } from '@xaendar/compiler';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../language-service/language-service', () => ({
  upsertVirtualFile: vi.fn()
}));

import type { ProjectLanguageService } from '../../language-service/language-service';
import { upsertVirtualFile } from '../../language-service/language-service';
import { createShim } from './shim.utils';

beforeEach(() => {
  vi.clearAllMocks();
});

const typecheckBody = (text: string): TypeCheckResult => ({ text } as unknown as TypeCheckResult);

describe('createShim()', () => {
  it('builds the shim for a single component, importing it by its class name', () => {
    const componentData = new Map([['/src/foo/foo.component.ts', ['FooComponent']]]);

    const shim = createShim(componentData, typecheckBody('function typeCheck() {}'));

    expect(shim.path).toBe('/src/foo/foo.component.ts.FooComponent.__typecheck__.ts');
    expect(shim.classNames).toEqual(['FooComponent']);
    expect(shim.bodyLineOffset).toBe(4);
    expect(shim.code).toBe([
      "import { FooComponent } from './foo.component';",
      '',
      'declare const root: InstanceType<typeof FooComponent>;',
      '',
      'function typeCheck() {}'
    ].join('\n'));
  });

  it('registers the generated shim as a virtual file', () => {
    const componentData = new Map([['/src/foo/foo.component.ts', ['FooComponent']]]);

    const shim = createShim(componentData, typecheckBody('function typeCheck() {}'));

    expect(upsertVirtualFile).toHaveBeenCalledWith(shim.path, shim.code);
  });

  it('merges multiple imported components into a single intersection type, importing each by its path relative to the shim', () => {
    const componentData = new Map([
      ['/src/foo/foo.component.ts', ['FooComponent']],
      ['/src/bar/bar.directive.ts', ['BarDirective', 'BarBaseDirective']]
    ]);

    const shim = createShim(componentData, typecheckBody('body'));

    expect(shim.classNames).toEqual(['FooComponent', 'BarDirective', 'BarBaseDirective']);
    expect(shim.bodyLineOffset).toBe(5);
    expect(shim.code).toBe([
      "import { FooComponent } from './foo.component';",
      "import { BarDirective, BarBaseDirective } from '../bar/bar.directive';",
      '',
      'declare const root: InstanceType<typeof FooComponent> & InstanceType<typeof BarDirective> & InstanceType<typeof BarBaseDirective>;',
      '',
      'body'
    ].join('\n'));
  });

  it('registers the shim in the language service of the given project instead of the default one', () => {
    const project = { upsertVirtualFile: vi.fn() } as unknown as ProjectLanguageService;

    const shim = createShim(new Map([['/src/foo/foo.component.ts', ['FooComponent']]]), typecheckBody('body'), project);

    expect(project.upsertVirtualFile).toHaveBeenCalledWith(shim.path, shim.code);
    expect(upsertVirtualFile).not.toHaveBeenCalled();
  });

  it('names the shim with the given name', () => {
    const shim = createShim(new Map([['/src/foo/foo.component.ts', ['FooComponent']]]), typecheckBody('body'), undefined, 'completion');

    expect(shim.path).toBe('/src/foo/foo.component.ts.FooComponent.__completion__.ts');
  });
});
