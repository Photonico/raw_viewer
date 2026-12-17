import * as vscode from 'vscode';

const labels = {
  fitToWindow: 'Fit to Window',
  autoShowExif: 'Show EXIF Automatically',
  separateRawFiles: 'Browse RAW Separately',
  confirmTrash: 'Confirm Move to Trash',
  advanceAfterTrash: 'Advance After Trash'
} as const;

type setting_key = keyof typeof labels;
const keys = Object.keys(labels) as setting_key[];
const config = () => vscode.workspace.getConfiguration('rawViewer');

export function enabled(key: setting_key) {
  return config().get<boolean>(key, true) !== false;
}

export class viewer_settings implements vscode.TreeDataProvider<vscode.TreeItem> {
  private readonly change = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.change.event;
  private readonly descriptions: Record<string, { description: string }>;

  constructor(ctx: vscode.ExtensionContext) {
    this.descriptions = ctx.extension.packageJSON.contributes.configuration.properties;
    const tree = vscode.window.createTreeView('rawViewer.settings', {
      treeDataProvider: this,
      manageCheckboxStateManually: true
    });
    ctx.subscriptions.push(
      this.change,
      tree,
      tree.onDidChangeCheckboxState(({ items }) => {
        for (const [item, state] of items) {
          const key = keys.find((key) => key === item.id);
          if (key) void this.set(key, state === vscode.TreeItemCheckboxState.Checked);
        }
      }),
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (event.affectsConfiguration('rawViewer')) this.change.fire();
      }),
      vscode.commands.registerCommand('rawViewer.toggleFit', () =>
        this.set('fitToWindow', !enabled('fitToWindow'))
      ),
      vscode.commands.registerCommand('rawViewer.toggleExif', () =>
        this.set('autoShowExif', !enabled('autoShowExif'))
      ),
      vscode.commands.registerCommand('rawViewer.preferences', () =>
        vscode.commands.executeCommand('workbench.action.openSettings', '@ext:' + ctx.extension.id)
      )
    );
  }

  async set(key: setting_key, value: boolean) {
    const settings = config();
    // A folder's settings must never turn off confirmation for the user.
    const workspace = key !== 'confirmTrash' && settings.inspect(key)?.workspaceValue !== undefined;
    try {
      await settings.update(
        key,
        value,
        workspace ? vscode.ConfigurationTarget.Workspace : vscode.ConfigurationTarget.Global
      );
    } catch (error) {
      this.change.fire();
      void vscode.window.showErrorMessage('Could not update ' + labels[key] + '. ' + String(error));
    }
  }

  getTreeItem(item: vscode.TreeItem) {
    return item;
  }

  getChildren() {
    const items = keys.map((key) => {
      const item = new vscode.TreeItem(labels[key]);
      item.id = key;
      item.tooltip = this.descriptions['rawViewer.' + key].description;
      item.checkboxState = enabled(key)
        ? vscode.TreeItemCheckboxState.Checked
        : vscode.TreeItemCheckboxState.Unchecked;
      return item;
    });
    const more = new vscode.TreeItem('Open Settings');
    more.iconPath = new vscode.ThemeIcon('gear');
    more.command = { command: 'rawViewer.preferences', title: 'Open Settings' };
    return [...items, more];
  }
}
