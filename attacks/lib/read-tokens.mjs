import { DesignTokenProject } from '@xaendar/design-tokens';

/*
  Reads the design tokens of a project, as the build, the development server and the editor do, in a process of its own:
  a file that never ends would keep the suite. Writes the names it found.
*/
const project = new DesignTokenProject({ dir: process.argv[2], tokens: [] });
console.log([...project.variables.declarations.keys()].join(' '));
