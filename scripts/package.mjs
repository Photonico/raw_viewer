import { mkdir } from 'node:fs/promises';
import { createVSIX } from '@vscode/vsce';
import { createRequire } from 'node:module';
const { name, version } = createRequire(import.meta.url)('../package.json');
const target = process.platform + '-' + process.arch;
await mkdir('release', { recursive: true });
await createVSIX({
  target,
  dependencies: false,
  packagePath: 'release/' + name + '-' + target + '-' + version + '.vsix'
});
