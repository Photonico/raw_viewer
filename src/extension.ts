import { navigate } from './navigation';
import { copy_raw_file } from './clipboard';
import * as vscode from 'vscode';
import { basename } from 'node:path';
import { randomUUID } from 'node:crypto';
import { photo_cache, fields, raw_pattern, read_tags, Tags } from './photo';
import { enabled, viewer_settings } from './settings';

class sidebar_rows implements vscode.TreeDataProvider<vscode.TreeItem> {
  private change = new vscode.EventEmitter<void>();
  onDidChangeTreeData = this.change.event;
  items: vscode.TreeItem[] = [];
  set(items: vscode.TreeItem[]) {
    this.items = items;
    this.change.fire();
  }
  getTreeItem(item: vscode.TreeItem) {
    return item;
  }
  getChildren() {
    return this.items;
  }
  dispose() {
    this.change.dispose();
  }
}

export function activate(ctx: vscode.ExtensionContext) {
  const settings = new viewer_settings(ctx);
  const info = new sidebar_rows();
  const empty = () => info.set([new vscode.TreeItem('Open a photo to inspect its metadata.')]);
  empty();
  ctx.subscriptions.push(info, vscode.window.registerTreeDataProvider('rawViewer.exif', info));

  const addresses = new WeakMap<vscode.WebviewPanel, vscode.Uri>();
  let current: vscode.WebviewPanel | undefined;
  const cache = new photo_cache();
  const media = vscode.Uri.joinPath(ctx.extensionUri, 'dist', 'media');
  const executable = (name: string) =>
    ctx.asAbsolutePath('dist/bin/' + name + (process.platform === 'win32' ? '.exe' : ''));
  const binary = executable('raw_decoder');
  const copy_file = async (panel: vscode.WebviewPanel) => {
    const uri = addresses.get(panel);
    if (!panel.active || !uri || !raw_pattern.test(uri.fsPath)) return;
    try {
      await copy_raw_file(executable('raw_copy'), uri);
      vscode.window.setStatusBarMessage('File copied', 1800);
    } catch (error) {
      void vscode.window.showErrorMessage('RAW Viewer: ' + String(error));
    }
  };
  function copy_current() {
    if (!current?.active) return;
    const uri = addresses.get(current);
    if (!uri) return;
    if (raw_pattern.test(uri.fsPath)) return copy_file(current);
    return current.webview.postMessage({ type: 'copyImage' });
  }
  for (const command of ['rawViewer.copy', 'rawViewer.copyFile', 'rawViewer.copyImage'])
    ctx.subscriptions.push(vscode.commands.registerCommand(command, copy_current));
  const provider: vscode.CustomReadonlyEditorProvider = {
    openCustomDocument(uri) {
      return { uri, dispose() {} };
    },
    resolveCustomEditor({ uri }, panel) {
      addresses.set(panel, uri);
      const view = panel.webview;
      const path = uri.fsPath;
      const raw = raw_pattern.test(path);
      const file = basename(path);
      let tags: Tags = {},
        dimensions = '',
        size = '',
        status = 'Reading metadata…';
      let navigating = false;
      let task: AbortController | undefined;
      const update = () => {
        if (current !== panel) return;
        const entries = fields(tags);
        const rows = [['File', file], ['Dimensions', dimensions], ['Size', size], ...entries]
          .filter(([, v]) => v)
          .map(([label, value]) => {
            const item = new vscode.TreeItem(label);
            item.description = value;
            item.tooltip = value;
            return item;
          });
        if (!entries.length) rows.push(new vscode.TreeItem(status || 'No EXIF data available.'));
        info.set(rows);
      };
      const active = () => {
        if (panel.active && current !== panel) {
          current = panel;
          update();
          if (enabled('autoShowExif')) {
            void vscode.commands.executeCommand('rawViewer.exif.focus', { preserveFocus: true });
          }
        } else if (!panel.active && current === panel) {
          current = undefined;
          empty();
        }
      };
      const subs: vscode.Disposable[] = [
        panel.onDidChangeViewState(active),
        vscode.workspace.onDidChangeConfiguration((e) => {
          if (e.affectsConfiguration('rawViewer.fitToWindow'))
            void view.postMessage({ fit: enabled('fitToWindow') });
          if (
            current === panel &&
            e.affectsConfiguration('rawViewer.autoShowExif') &&
            enabled('autoShowExif')
          )
            void vscode.commands.executeCommand('rawViewer.exif.focus', { preserveFocus: true });
        }),
        view.onDidReceiveMessage(async (msg) => {
          if (msg.type === 'copyFile') return copy_file(panel);
          if (msg.type === 'imageCopied') {
            if (msg.ok) vscode.window.setStatusBarMessage('Image copied', 1800);
            else void vscode.window.showErrorMessage('RAW Viewer: Could not copy the image. ' + msg.error);
            return;
          }
          if (msg.type === 'key' && !navigating) {
            navigating = true;
            try {
              await navigate(panel, uri, msg.key);
            } catch (err) {
              void vscode.window.showErrorMessage('RAW Viewer: ' + String(err));
            } finally {
              navigating = false;
            }
            return;
          }
          if (msg.type === 'size') {
            dimensions = Number(msg.width) + ' × ' + Number(msg.height);
            update();
            return;
          }
          if (msg.type !== 'ready') return;
          task?.abort();
          task = new AbortController();
          const signal = task.signal;
          const fit = enabled('fitToWindow');
          try {
            if (uri.scheme !== 'file' && uri.scheme !== 'vscode-remote')
              throw Error('A local filesystem is required.');
            if (!raw) {
              void view.postMessage({ fit, url: view.asWebviewUri(uri).toString() });
              tags = await read_tags(path);
            } else {
              const photo = await cache.load(binary, path, signal);
              if (signal.aborted) return;
              tags = photo.tags;
              void view.postMessage({ fit, width: tags.width, height: tags.height, data: photo.data });
            }
            status = '';
          } catch (err) {
            if (signal.aborted) return;
            status = 'Could not read metadata.';
            if (raw) void view.postMessage({ error: 'Unable to decode RAW image. ' + String(err) });
          }
          update();
        })
      ];
      panel.onDidDispose(() => {
        task?.abort();
        subs.forEach((d) => d.dispose());
        if (current === panel) {
          current = undefined;
          empty();
        }
      });
      active();
      void vscode.workspace.fs.stat(uri).then(
        (stat) => {
          size = (stat.size / 1e6).toFixed(2) + ' MB';
          update();
        },
        () => {}
      );
      view.options = { enableScripts: true, localResourceRoots: [media, vscode.Uri.joinPath(uri, '..')] };
      const nonce = randomUUID();
      const script = view.asWebviewUri(vscode.Uri.joinPath(media, 'viewer.js'));
      view.html = `<!doctype html><html lang="en"><head>
                <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${view.cspSource}; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'">
                <style nonce="${nonce}">body{margin:0;padding:0;height:100vh;display:grid;place-items:safe center;overflow:auto}
                .fit{max-width:100vw;max-height:100vh;object-fit:contain}span{padding:1em}</style></head>
                <body data-vscode-context='{"webviewSection":"${raw ? 'raw' : 'image'}","preventDefaultContextMenuItems":true}'><span>Opening photo…</span><script nonce="${nonce}" src="${script}"></script></body></html>`;
    }
  };
  ctx.subscriptions.push(vscode.window.registerCustomEditorProvider('rawViewer.photo', provider));
  if (ctx.extensionMode === vscode.ExtensionMode.Test)
    return {
      info,
      settings,
      page: (key: string) => current && navigate(current, addresses.get(current)!, key)
    };
}
