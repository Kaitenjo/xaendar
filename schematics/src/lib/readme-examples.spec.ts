import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createReadmeFiles } from './readme-examples.ts';

const README = readFileSync(resolve(import.meta.dirname, '../../../README.md'), 'utf8');

describe('createReadmeFiles()', () => {
  it('gives the examples of the README the files their imports name', () => {
    const files = createReadmeFiles(README);

    expect(Object.keys(files).sort()).toEqual([
      'readme-example/counter/counter.xd.component.css',
      'readme-example/counter/counter.xd.component.html',
      'readme-example/counter/counter.xd.component.ts',
      'readme-example/readme-example.xd.component.css',
      'readme-example/readme-example.xd.component.html',
      'readme-example/readme-example.xd.component.spec.ts',
      'readme-example/readme-example.xd.component.ts'
    ]);
    expect(files['readme-example/counter/counter.xd.component.ts']).toMatch(/^\/\/ counter\.xd\.component\.ts\n[^]*this\.changed\.dispatch\(this\.count\(\)\);\n {2}\}\n\}\n$/);
    expect(files['readme-example/counter/counter.xd.component.html']).toMatch(/^<!-- counter[^]*<button[^]*\}\n$/);
    expect(files['readme-example/readme-example.xd.component.html']).toMatch(/^@import \{ CounterComponent \} from '\.\/counter\/counter\.xd\.component';\n[^]*\/>\n$/);
  });

  it('refuses a README without one of the examples, instead of trying the others alone', () => {
    const missing = 'README.md must show counter.xd.component.ts';

    expect(() => createReadmeFiles('# Xaendar')).toThrow(missing);
    expect(() => createReadmeFiles(README.replace('// counter.xd.component.ts\n', ''))).toThrow(missing);
    expect(() => createReadmeFiles(README.replace('@import {', '<!-- parent -->\n@import {'))).toThrow(missing);
  });
});
