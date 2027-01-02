import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The jobs of `release.yml`, their text by name.
 */
const JOBS = new Map(readFileSync(resolve(import.meta.dirname, '../../.github/workflows/release.yml'), 'utf-8')
  .split(/^jobs:$/m)[1]
  // A comment before a job is of the job
  .replace(/^ *#.*\n/gm, '')
  .split(/^ {2}(?=[\w-]+:$)/m)
  .slice(1)
  .map(text => [text.slice(0, text.indexOf(':')), text]));

/**
 * Collects the packages a script imports at run time, by itself or through the scripts it imports.
 *
 * @param path - The path of the script.
 * @returns The specifiers of the packages, the modules of Node left out.
 */
function collectPackages(path: string): string[] {
  const imports = Array.from(readFileSync(path, 'utf-8').matchAll(/^(?:import|export) (?!type )(?:.* from )?'(.+)';$/gm), ([, specifier]) => specifier);
  return imports.filter(specifier => !specifier.startsWith('node:')).flatMap(specifier => specifier.startsWith('.') ? collectPackages(join(path, '..', specifier)) : specifier);
}

describe('release.yml', () => {
  it('installs the packages of the lockfile in no job that can push or publish on npm', () => {
    const installing = Array.from(JOBS).filter(([, text]) => /npm (?:ci|i|install)\b(?! --global npm@[\d.]+$)|npm run|npx/m.test(text.replace('npm run checkout-release', '')));

    expect(installing.map(([name]) => name)).toEqual(['pack', 'extension']);
    for (const [, text] of installing) {
      expect(text).not.toContain('contents: write');
      expect(text).not.toContain('environment: release');
    }

    expect(JOBS.get('pack')).not.toMatch(/id-token|environment:|secrets/);
  });

  it('gives the token of Open VSX to a job of its own, which installs nothing', () => {
    expect(Array.from(JOBS).filter(([, text]) => text.includes('OVSX_PAT')).map(([name]) => name)).toEqual(['open-vsx']);
    expect(JOBS.get('open-vsx')).toContain('node src/publish-open-vsx.ts');
    expect(JOBS.get('open-vsx')).not.toContain('id-token');
  });

  it('runs in the jobs with the credentials scripts Node runs alone', () => {
    expect(JOBS.get('release')).toContain('node schematics/src/deploy.ts "--bump=$BUMP" "--candidate=$CANDIDATE" --job=release');
    for (const script of ['deploy', 'checkout-release', 'check-release', 'publish', 'update-version', 'release-changelog', 'check-packed', 'commit-release', 'tag-release', 'publish-open-vsx']) {
      expect([script, collectPackages(join(import.meta.dirname, `${script}.ts`))]).toEqual([script, []]);
    }
  });

  it('gives a candidate no token to push with, and runs none of the jobs after its packages', () => {
    for (const job of ['pack', 'release']) {
      expect(JOBS.get(job)).toContain('"--candidate=$CANDIDATE"');
      expect(JOBS.get(job)).toContain('CANDIDATE: ${{ inputs.candidate }}');
    }

    expect(JOBS.get('release')).toContain('persist-credentials: ${{ !inputs.candidate }}');
    expect(JOBS.get('release')).not.toMatch(/GITHUB_TOKEN|GH_TOKEN|github\.token/);
    expect(Array.from(JOBS).filter(([, text]) => /^ {4}if: .*!inputs\.candidate/m.test(text)).map(([name]) => name)).toEqual(['extension', 'open-vsx', 'docs']);
  });
});
