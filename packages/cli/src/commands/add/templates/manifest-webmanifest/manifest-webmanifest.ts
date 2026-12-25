/**
 * Generates the content of `public/manifest.webmanifest`: how the application is called and shown once installed. Its URLs are relative
 * to the file, so that they follow the base of the build.
 *
 * @param name - The name of the project.
 * @returns The formatted JSON string.
 */
export function manifestWebmanifest(name: string): string {
  return `${JSON.stringify({
    name,
    short_name: name,
    start_url: '.',
    scope: '.',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: [
      { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }
    ]
  }, null, 2)}\n`;
}
