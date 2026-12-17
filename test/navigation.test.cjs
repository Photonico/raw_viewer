const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { buildSync } = require('esbuild');
const bundle = buildSync({
  entryPoints: ['source/navigation.ts'],
  bundle: true,
  platform: 'node',
  external: ['vscode'],
  write: false,
  define: { navigator: 'undefined' }
}).outputFiles[0].text;
function setup(settings = {}) {
  const events = [];
  const api = {
    Uri: { joinPath: (uri, name) => ({ ...uri, fsPath: path.join(uri.fsPath, name) }) },
    FileType: { File: 1 },
    env: {},
    workspace: {
      getConfiguration(section) {
        assert.equal(section, 'rawViewer');
        return { get: (key, fallback) => settings[key] ?? fallback };
      },
      fs: {
        readDirectory: async () =>
          ['1.arw', '10.nef', '2.cr3', '2.png', '2.jpg', '2.doc'].map((file) => [file, 1]),
        delete: async (uri, options) => events.push(['delete', path.basename(uri.fsPath), options])
      }
    },
    window: { showWarningMessage: async () => 'Move to Trash' },
    commands: { executeCommand: async (command, uri) => events.push([command, path.basename(uri.fsPath)]) }
  };
  const mod = { exports: {} };
  new Function('require', 'module', bundle)((name) => (name === 'vscode' ? api : require(name)), mod);
  const panel = { active: true, dispose: () => events.push(['dispose']) };
  const run = (key) => mod.exports.navigate(panel, { fsPath: path.resolve('2.cr3'), scheme: 'file' }, key);
  return { api, events, run, panel };
}
test('Page keys follow numeric order and skip exports', async () => {
  const { run, events } = setup();
  await run('PageDown');
  await run('PageUp');
  assert.deepEqual(events, [
    ['vscode.openWith', '10.nef'],
    ['vscode.openWith', '1.arw']
  ]);
});
test('Paging can include other images without opening unsupported files', async () => {
  const { run, events } = setup({ separateRawFiles: false });
  await run('PageDown');
  assert.deepEqual(events, [['vscode.openWith', '2.jpg']]);
});
test('Trash asks before moving one file and advancing by default', async () => {
  const { run, events, api } = setup();
  api.window.showWarningMessage = async (message, options, action) => {
    assert.match(message, /2\.cr3/);
    assert.equal(options.modal, true);
    events.push(['confirm']);
    return action;
  };
  await run('Delete');
  assert.deepEqual(events, [
    ['confirm'],
    ['delete', '2.cr3', { recursive: false, useTrash: true }],
    ['dispose'],
    ['vscode.openWith', '10.nef']
  ]);
});
test('Changing confirmation takes effect on the next keypress and preserves Trash semantics', async () => {
  const prefs = { confirmTrash: true, advanceAfterTrash: false };
  const { api, run, events } = setup(prefs);
  api.window.showWarningMessage = async () => undefined;
  await run('Delete');
  assert.deepEqual(events, []);
  prefs.confirmTrash = false;
  api.window.showWarningMessage = async () => assert.fail('Unexpected confirmation');
  await run('Delete');
  assert.deepEqual(events, [['delete', '2.cr3', { recursive: false, useTrash: true }], ['dispose']]);
});
test('No confirmation still respects active tab and local file checks', async () => {
  const { api, panel, run, events } = setup({ confirmTrash: false });
  panel.active = false;
  await run('Delete');
  panel.active = true;
  api.env.remoteName = 'ssh';
  await assert.rejects(run('Delete'));
  assert.deepEqual(events, []);
});
test('No deletion on cancellation, inactive tabs or remote hosts', async () => {
  const { api, run, events, panel } = setup();
  panel.active = false;
  await run('Delete');
  panel.active = true;
  api.env.remoteName = 'ssh';
  await assert.rejects(run('Delete'));
  api.env.remoteName = undefined;
  api.window.showWarningMessage = async () => undefined;
  await run('Delete');
  assert.deepEqual(events, []);
});
test('Failed Trash has no permanent fallback', async () => {
  const { api, run, events } = setup({ confirmTrash: false });
  api.workspace.fs.delete = async (uri, options) => {
    events.push(options.useTrash);
    throw Error('unavailable');
  };
  await assert.rejects(run('Delete'), /unavailable/);
  assert.deepEqual(events, [true]);
});
test('Viewer handles zoom, fit, panning and paging', () => {
  const handlers = {},
    messages = [],
    moves = [];
  const element = {
    naturalWidth: 600,
    naturalHeight: 400,
    style: {},
    classList: { toggle() {} },
    getBoundingClientRect() {
      return { width: parseFloat(this.style.width) || 300, height: 200, left: 0, top: 0 };
    }
  };
  const ctx = {
    window: { addEventListener: (k, v) => (handlers[k] = v) },
    document: { body: { replaceChildren() {} } },
    innerWidth: 300,
    innerHeight: 200,
    scrollBy: (...x) => moves.push(x),
    acquireVsCodeApi: () => ({ postMessage: (m) => messages.push(m) })
  };
  vm.runInNewContext(fs.readFileSync('source/viewer.js', 'utf8'), ctx);
  ctx.show(element, 600, 400);
  const key = (k) => handlers.keydown({ key: k, preventDefault() {} });
  handlers.wheel({ ctrlKey: true, deltaY: -1, preventDefault() {} });
  assert(parseFloat(element.style.width) > 300);
  key('1');
  assert.equal(element.style.width, '600px');
  key('ArrowDown');
  assert.deepEqual(moves.at(-1), [0, 64]);
  key('0');
  assert.equal(element.style.width, '');
  key('PageDown');
  assert.equal(messages.at(-1).key, 'PageDown');
});
