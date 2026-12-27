import { describe, expect, it } from 'vitest';
import { collectFolder, collectOutside, langOf, referencesOf } from './source-files.utils';

describe('langOf', () => {
  it.each([
    ['a.xd.component.ts', 'ts'],
    ['App.tsx', 'ts'],
    ['a.js', 'ts'],
    ['a.jsx', 'ts'],
    ['a.mjs', 'ts'],
    ['a.xd.component.html', 'html'],
    ['App.vue', 'html'],
    ['App.svelte', 'html'],
    ['a.CSS', 'css'],
    ['a.scss', 'css'],
    ['a.less', 'css'],
    ['tsconfig.json', 'json'],
    ['setup.sh', 'bash'],
    ['notes.txt', 'text'],
    ['unknown-event-error.txt', 'error'],
    ['for-errors.txt', 'error'],
    ['errors.ts', 'ts'],
    ['Makefile', 'text']
  ])('infers the language of %s', (fileName, lang) => {
    expect(langOf(fileName)).toBe(lang);
  });
});

describe('collectFolder', () => {
  const registry = {
    '../examples/a/counter/counter.xd.component.html': 'html',
    '../examples/a/counter/counter.xd.component.ts': 'ts',
    '../examples/a/counter/counter.css': 'css',
    '../examples/a/counter/badge.xd.component.ts': 'badge ts',
    '../examples/a/counter/badge.xd.component.html': 'badge html',
    '../examples/a/counter/counter.spec.ts': 'spec',
    '../examples/a/counter/store.ts': 'store',
    '../examples/a/counter-other/counter-other.xd.component.ts': 'other'
  };

  it('collects the files of the folder only', () => {
    const names = collectFolder(registry, '../examples/a/counter').map(file => file.name);
    expect(names).not.toContain('counter-other.xd.component.ts');
    expect(names).not.toContain('counter.spec.ts');
  });

  it('puts the component named after the folder first, class then template then style', () => {
    expect(collectFolder(registry, '../examples/a/counter').map(file => file.name)).toEqual([
      'counter.xd.component.ts',
      'counter.xd.component.html',
      'counter.css',
      'badge.xd.component.ts',
      'badge.xd.component.html',
      'store.ts'
    ]);
  });

  it('keeps the content and infers the language', () => {
    expect(collectFolder(registry, '../examples/a/counter')[1]).toEqual({ name: 'counter.xd.component.html', lang: 'html', code: 'html' });
  });

  it('collects sub folders, named relatively to the folder', () => {
    const files = collectFolder({ '../x/main/child/child.xd.component.ts': 'c', '../x/main/main.xd.component.ts': 'm' }, '../x/main');
    expect(files.map(file => file.name)).toEqual(['main.xd.component.ts', 'child/child.xd.component.ts']);
  });

  it('returns nothing for an unknown folder', () => {
    expect(collectFolder(registry, '../examples/nope')).toEqual([]);
  });
});

describe('referencesOf', () => {
  it('finds the imports, the template and the stylesheets, from the folder of the file', () => {
    const code = `import { signal } from '@xaendar/reactivity';
import type { Todo } from './todo';
import '../setup';
await import('./lazy');
@WebComponent({ styleUrl: './a.css', templateUrl: './a.xd.component.html' })
@WebComponent({ styleUrls: ['./b.css'] })`;
    expect(referencesOf('examples/a/counter/counter.ts', code)).toEqual([
      'examples/a/counter/todo',
      'examples/a/setup',
      'examples/a/counter/lazy',
      'examples/a/counter/a.css',
      'examples/a/counter/a.xd.component.html',
      'examples/a/counter/b.css'
    ]);
  });

  it('finds the imports of a template', () => {
    expect(referencesOf('a/b/c.html', "@import { Button } from '../shared/button.ts'")).toEqual(['a/shared/button.ts']);
  });
});

describe('collectOutside', () => {
  it('names the files out of the folder by the path leading to them, grouped by their folder', () => {
    const registry = {
      '../examples/shared/submit/submit.directive.ts': 'submit',
      '../examples/shared/button/button.css': 'css',
      '../examples/shared/button/button.xd.component.html': 'html',
      '../examples/shared/button/button.xd.component.ts': 'ts',
      '../examples/a/other/card.ts': 'card',
      '../examples/a/counter/counter.ts': 'own'
    };
    expect(collectOutside(registry, '../examples/a/counter').map(file => file.name)).toEqual([
      '../../shared/button/button.xd.component.ts',
      '../../shared/button/button.xd.component.html',
      '../../shared/button/button.css',
      '../../shared/submit/submit.directive.ts',
      '../other/card.ts'
    ]);
  });
});
