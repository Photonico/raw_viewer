import * as vscode from 'vscode';
import { basename } from 'node:path';
import { raw_pattern } from './photo';
import { enabled } from './settings';

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export function neighbors(names: string[], file: string, separate: boolean) {
  const ordered = names
    .filter((name) => {
      const raw = raw_pattern.test(name);
      if (!raw && !/\.(jpe?g|png|webp|gif|bmp)$/i.test(name)) return false;
      return !separate || raw === raw_pattern.test(file);
    })
    .sort(collator.compare);
  const index = ordered.indexOf(file);
  if (index < 0) throw Error('This photo is no longer in the folder.');
  return { previous: ordered[index - 1], next: ordered[index + 1] };
}

export async function navigate(panel: vscode.WebviewPanel, uri: vscode.Uri, key: string) {
  const trash = key === 'Delete' || (key === 'Backspace' && process.platform === 'darwin');
  if (!panel.active || (!trash && key !== 'PageUp' && key !== 'PageDown')) return;
  const column = panel.viewColumn;
  const folder = vscode.Uri.joinPath(uri, '..');
  const files = await vscode.workspace.fs.readDirectory(folder);
  const file = basename(uri.fsPath);
  const { previous, next } = neighbors(
    files.filter(([, type]) => type === vscode.FileType.File).map(([name]) => name),
    file,
    enabled('separateRawFiles')
  );
  let target: string | undefined = key === 'PageUp' ? previous : next;
  if (!panel.active) return;
  if (trash) {
    if (uri.scheme !== 'file' || vscode.env.remoteName)
      throw Error('Trash is available only for local photos.');
    if (enabled('confirmTrash')) {
      const action = 'Move to Trash';
      const choice = await vscode.window.showWarningMessage(
        'Move “' + file + '” to the Trash?',
        { modal: true },
        action
      );
      if (choice !== action || !panel.active) return;
    }
    await vscode.workspace.fs.delete(uri, { recursive: false, useTrash: true });
    target = enabled('advanceAfterTrash') ? (next ?? previous) : undefined;
    panel.dispose();
  }
  if (target)
    await vscode.commands.executeCommand(
      'vscode.openWith',
      vscode.Uri.joinPath(folder, target),
      'rawViewer.photo',
      { preview: true, viewColumn: column }
    );
}
