import * as vscode from 'vscode';
import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { raw_pattern } from './photo';

// Only accept the extension's active document. Never use a path supplied by the webview.
export async function copy_raw_file(binary: string, uri: vscode.Uri) {
  if (uri.scheme !== 'file' || vscode.env.remoteName) throw Error('Copy File requires a local photo.');
  if (!raw_pattern.test(uri.fsPath) || !(await stat(uri.fsPath)).isFile())
    throw Error('The original RAW file is unavailable.');

  const url = pathToFileURL(uri.fsPath).href;
  await new Promise<void>((resolve, reject) => {
    const child = spawn(binary, [uri.fsPath, url], {
      windowsHide: true,
      detached: process.platform === 'linux',
      stdio: ['ignore', 'pipe', 'ignore']
    });
    const timeout = setTimeout(() => {
      child.kill();
      reject(Error('The clipboard did not respond.'));
    }, 10000);
    child.once('error', (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    let result = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (text) => {
      result += text;
    });
    // Linux closes stdout once the selection is ready and serves it until replaced.
    child.stdout.once('end', () => {
      clearTimeout(timeout);
      child.unref();
      if (result.trim() === 'OK') resolve();
      else reject(Error('Could not copy the file to the system clipboard.'));
    });
  });
}
