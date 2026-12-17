const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');

function preview(section, write) {
  const handlers = {};
  const messages = [];
  const ctx = {
    acquireVsCodeApi: () => ({ postMessage: (message) => messages.push(message) }),
    window: { addEventListener: (type, listener) => (handlers[type] = listener) },
    document: {
      body: {
        dataset: { vscodeContext: JSON.stringify({ webviewSection: section }) },
        replaceChildren() {}
      },
      createElement(tag) {
        assert.equal(tag, 'canvas');
        return {
          getContext() {
            return { drawImage: (source, x, y) => assert.deepEqual([source, x, y], [image, 0, 0]) };
          },
          toBlob(callback, type) {
            callback({ type, width: this.width, height: this.height });
          }
        };
      }
    },
    ClipboardItem: class {
      constructor(data) {
        this.data = data;
      }
    },
    navigator: { clipboard: { write } },
    innerWidth: 400,
    innerHeight: 300,
    scrollBy() {}
  };
  const image = {
    naturalWidth: 4096,
    naturalHeight: 3072,
    style: {},
    classList: { toggle() {} },
    getBoundingClientRect: () => ({ width: 400, height: 300, left: -100, top: -50 })
  };
  runInNewContext(readFileSync('source/viewer.js', 'utf8'), ctx);
  if (section === 'image') {
    ctx.show(image, image.naturalWidth, image.naturalHeight);
    handlers.wheel({ ctrlKey: true, deltaY: -1, preventDefault() {} });
    assert(parseFloat(image.style.width) < image.naturalWidth);
  }
  const key = (modifiers) => {
    let prevented = false;
    handlers.keydown({
      key: 'c',
      ...modifiers,
      preventDefault: () => (prevented = true),
      stopImmediatePropagation() {}
    });
    return prevented;
  };
  return { handlers, messages, key };
}

test('RAW shortcuts and system Copy request the original file even before decoding', () => {
  const { handlers, messages, key } = preview('raw');
  assert(key({ metaKey: true }));
  assert(key({ ctrlKey: true }));
  handlers.copy({ preventDefault() {} });
  key({ ctrlKey: true, repeat: true });
  assert(!key({ ctrlKey: true, shiftKey: true }));
  assert(!key({ altKey: true, metaKey: true }));
  assert(!key({}));
  assert.deepEqual(messages.map((m) => m.type), ['ready', 'copyFile', 'copyFile', 'copyFile']);
  for (const message of messages) assert.deepEqual(Object.keys(message), ['type']);
});

test('Image shortcuts and the context menu copy full pixels independent of zoom and pan', async () => {
  const writes = [];
  const { handlers, key, messages } = preview('image', async ([item]) => {
    writes.push(await item.data['image/png']);
  });
  for (const action of [
    () => key({ metaKey: true }),
    () => key({ ctrlKey: true }),
    () => handlers.message({ data: { type: 'copyImage' } }),
    () => handlers.copy({ preventDefault() {} })
  ]) {
    action();
    await new Promise(setImmediate);
    assert.equal(messages.at(-1).type, 'imageCopied');
    assert.equal(messages.at(-1).ok, true);
  }
  assert.deepEqual(writes, Array(4).fill({ type: 'image/png', width: 4096, height: 3072 }));
});

test('Copy failure reports an error and allows retry', async () => {
  let attempts = 0;
  const { key, messages } = preview('image', async () => {
    if (!attempts++) throw Error('Permission denied');
  });
  key({ ctrlKey: true });
  await new Promise(setImmediate);
  assert.equal(messages.at(-1).ok, false);
  assert.match(messages.at(-1).error, /Permission denied/);
  key({ ctrlKey: true });
  await new Promise(setImmediate);
  assert.equal(messages.at(-1).ok, true);
});
