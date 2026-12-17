const vscode = require('vscode');
const path = require('node:path');
const assert = require('node:assert/strict');
const samples = require('../.raws/sources.json').samples;

exports.run = async function () {
  const extension = vscode.extensions.getExtension('ConAntares.raw-photo-viewer');
  const { info, settings, page } = await extension.activate();
  const options = () => settings.getChildren().filter((item) => item.checkboxState !== undefined);
  assert.deepEqual(
    options().map((item) => item.id),
    ['fitToWindow', 'autoShowExif', 'separateRawFiles', 'confirmTrash', 'advanceAfterTrash']
  );
  const commands = await vscode.commands.getCommands();
  for (const name of [
    'rawViewer.settings.focus',
    'rawViewer.exif.focus',
    'rawViewer.copy',
    'rawViewer.copyImage',
    'rawViewer.copyFile'
  ])
    assert(commands.includes(name), name);
  await vscode.commands.executeCommand('rawViewer.settings.focus');
  const preference = () => vscode.workspace.getConfiguration('rawViewer');
  const previous = preference().inspect('confirmTrash').globalValue;
  const confirm_state = () => options().find((item) => item.id === 'confirmTrash').checkboxState;
  try {
    await settings.set('confirmTrash', false);
    assert.equal(preference().get('confirmTrash'), false);
    assert.equal(confirm_state(), vscode.TreeItemCheckboxState.Unchecked);
    await preference().update('confirmTrash', true, vscode.ConfigurationTarget.Global);
    assert.equal(confirm_state(), vscode.TreeItemCheckboxState.Checked);
  } finally {
    await preference().update('confirmTrash', previous, vscode.ConfigurationTarget.Global);
  }
  const rows = () => Object.fromEntries(info.items.map((i) => [i.label, i.description]));
  async function check(sample, kind, key) {
    const name = sample[kind].file;
    const uri = vscode.Uri.file(path.resolve(__dirname, '../.raws', name));
    if (key) await page(key);
    else await vscode.commands.executeCommand('vscode.open', uri);
    for (let i = 0; i < 100 && (rows().File !== name || !rows().Dimensions); i++)
      await new Promise((resolve) => setTimeout(resolve, 100));
    const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    console.log('Checking', name, input?.viewType, JSON.stringify(rows()));
    assert.equal(input?.viewType, 'rawViewer.photo');
    assert.equal(rows().File, name);
    assert.equal(rows().Dimensions, sample.render_size.join(' × '));
    if (kind === 'raw') assert.ok(rows().Camera && rows().ISO);
    else assert.equal(rows().ISO, undefined);
  }
  const ordered = [...samples].sort((a, b) => a.raw.file.localeCompare(b.raw.file));
  for (const [index, sample] of ordered.entries()) await check(sample, 'raw', index ? 'PageDown' : undefined);
  await check(ordered.at(-2), 'raw', 'PageUp');
  for (const kind of ['png', 'jpg']) for (const sample of samples) await check(sample, kind);
  console.log('RAW Viewer integration checks passed');
};
