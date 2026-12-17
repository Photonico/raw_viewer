import { build } from 'esbuild';
import { copyFile, mkdir } from 'node:fs/promises';
await build({
  entryPoints: ['source/extension.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  outfile: 'dist/extension.js',
  external: ['vscode'],
  // Exifr's Node reader must not detect the extension host as a browser.
  define: { navigator: 'undefined' }
});
await copyFile('node_modules/exifr/LICENSE', 'dist/exifr.LICENSE');
await mkdir('dist/media', { recursive: true });
await copyFile('source/viewer.js', 'dist/media/viewer.js');
