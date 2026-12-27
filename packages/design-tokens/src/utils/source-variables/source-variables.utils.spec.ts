import { describe, expect, it } from 'vitest';
import { readSourceVariables } from './source-variables.utils';

describe('readSourceVariables()', () => {
  it('reads the names a file gives a value to, with their place', () => {
    const text = `<div style.--a="{ x }" style="--b: 1; color: red">
      setProperty('--c', x); ({ "--d": 1 }); css\`--e : 2\`; @HostAttribute('style.--f') <p style:--g={x}>`;
    const { named } = readSourceVariables(text);

    expect(named.map(({ name }) => name)).toEqual(['--a', '--b', '--c', '--d', '--e', '--f', '--g']);
    expect(named.map(({ span }) => text.slice(span.start, span.end))).toEqual(['--a', '--b', '--c', '--d', '--e', '--f', '--g']);
  });

  it('reads the names a file asks for, which it gives no value to', () => {
    expect(readSourceVariables('getPropertyValue(\'--a\'); x = "var(--b, 1)"')).toEqual({ named: [], prefixes: [], known: [], reads: ['--a', '--b'], imports: [] });
  });

  it('reads the beginning of a name a template literal makes, but a class or a name it reads', () => {
    expect(readSourceVariables('setProperty(`--space-${step}`, x); setProperty(`--${name}`, x); `card--${kind}`; `${block}--${kind}`; `var(--gap-${step})`').prefixes).toEqual(['--space-', '--']);
  });

  it('reads the beginning of a name an addition makes, which is no name given a value to', () => {
    const { named, prefixes } = readSourceVariables('setProperty("--space-" + step, x); ({ [\'--gap-\' + step]: x }); getPropertyValue("--no-" + step); "var(--no-" + step');

    expect([named, prefixes]).toEqual([[], ['--space-', '--gap-']]);
  });

  it.each([
    'setProperty(`--${name}`, x)', 'setProperty("--" + name, x)', 'style={{ [`--${name}`]: x }}', '({ [\'--\' + name]: x })', '`--${name}: ${x};`', '`--${name}-color: ${x};`',
    'const key = `--${name}`; style.setProperty(key, x)', 'const key = "--" + name; style.setProperty(key, x)', 'style[`--${name}`] = x', 'Object.fromEntries(Object.entries(theme).map(([name, x]) => [`--${name}`, x]))',
    'css += "--" + name + ": " + x', '":root{--" + name + "-color:" + x'
  ])('takes any name for given a value to by %s', text => {
    expect(readSourceVariables(text).prefixes).toEqual(['--']);
  });

  it.each([
    '`--${name}=${x}`', '"--" + name', 'spawn("a", [`--${name}`, "--" + name])', 'x ? [`--${name}`] : []', '`${block}--${name}: `', 'args[`--${name}`] === x',
    '"card--" + name + ": "', 'setProperty("--a", x); block + "--" + name'
  ])('takes %s for an option of a command or a class', text => {
    expect(readSourceVariables(text).prefixes).toEqual([]);
  });

  it('reads the names a component documents', () => {
    expect(readSourceVariables('@cssprop --a - The gap. @cssproperty {<color>} [--b=red] - The color.').known).toEqual(['--a', '--b']);
  });

  it('reads what a file imports from a package only to load it, which may be a stylesheet', () => {
    const text = 'import "swiper/css"; import(\'@acme/ui\'); import x from "vue"; import "./main"; import "node:fs"; import "@/styles"; import(`a/${b}`)';

    expect(readSourceVariables(text).imports).toEqual(['swiper/css', '@acme/ui']);
  });

  it('reads an import after a quote left open', () => {
    expect(readSourceVariables('// taken from "\nimport \'./a.css\'; styleUrls: [\n  \'./b.css\'').imports).toEqual(['./a.css', './b.css']);
  });

  it('reads the stylesheets a file imports, names or links', () => {
    expect(readSourceVariables(`import 'a.css'; import styles from "./b.scss?inline"; import('c.less'); @WebComponent({ styleUrl: './d.css' }); @Component({ styleUrls: ['./e.css'] })
      <link rel="stylesheet" href="/f.css"> import x from './g';`)).toEqual({ named: [], prefixes: [], known: [], reads: [], imports: ['a.css', './b.scss?inline', 'c.less', './d.css', './e.css', '/f.css'] });
  });
});
