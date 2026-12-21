/**
 * Generates the content of the project's `.gitignore`.
 *
 * It leaves out of Git what the commands of the project write and can write again: the installed packages, the builds
 * (`dist`: the application, its client and server builds with server-side rendering, and the libraries of a
 * workspace), the coverage of `xd test --coverage` and the screenshots of the specs failing in a browser (`.vitest`).
 * It also leaves out the local environment files, which may hold secrets, the logs of npm and the files editors and
 * systems create.
 *
 * @returns The content of the `.gitignore`.
 */
export function gitignore(): string {
  return `# Installed packages
node_modules/

# Builds: the application, its client and server, the libraries
dist/

# Tests: the coverage, the screenshots of the specs that failed in a browser
coverage/
.vitest/

# Local environment, which may hold secrets
.env
.env.*
!.env.example

# Logs
*.log

# Editors and systems
.idea/
.DS_Store
Thumbs.db
`;
}
