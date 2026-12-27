import { afterEach, describe, expect, it } from 'vitest';
import { createRepository, removeRepositories } from './testing/release-repository.ts';

afterEach(removeRepositories);

describe('check-dependencies', () => {
  it('corrects the dependencies of a package and, given --check, only tells that they need it', () => {
    const { read, run, git } = createRepository({
      'package.json': '{ "version": "1.6.0", "devDependencies": { "vite": "^8.0.0" } }',
      'packages/core/package.json': JSON.stringify({ name: '@xaendar/core', version: '1.6.0', dependencies: { vite: '^7.0.0', '@xaendar/types': '1.6.0' } }, null, 2),
      'packages/core/index.ts': "import 'vite';\n"
    });

    const checked = run('check-dependencies.ts', ['--check']);
    expect(checked.status).toBe(1);
    expect(checked.output).toContain('Package @xaendar/core needs these changes: npm run check:dependencies makes them');
    expect(git('status', '--porcelain')).toBe('');

    expect(run('check-dependencies.ts').status).toBe(0);
    expect(JSON.parse(read('packages/core/package.json'))).toMatchObject({ dependencies: { vite: '^8.0.0' } });
    expect(read('packages/core/package.json')).not.toContain('@xaendar/types');
    expect(run('check-dependencies.ts', ['--check'])).toEqual({ status: 0, output: '' });
  });
});
