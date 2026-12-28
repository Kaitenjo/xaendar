/**
 * Generates the content of `public/offline.html`, the page a project rendering on the server shows when it cannot be reached. It is
 * whole on its own, without the scripts of the application, whose router would look for the page of the URL.
 *
 * @param name - The name of the project.
 * @returns The formatted HTML string.
 */
export function offlineHtml(name: string): string {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${name}: offline</title>
    <style>
      :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
      body { display: grid; place-content: center; min-height: 100vh; margin: 0; padding: 1rem; box-sizing: border-box; text-align: center; }
    </style>
  </head>
  <body>
    <h1>You are offline</h1>
    <p>This page needs the network. <a href="">Try again</a></p>
  </body>
</html>
`;
}
