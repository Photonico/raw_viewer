'use strict';
const host = acquireVsCodeApi();
const raw = JSON.parse(document.body.dataset?.vscodeContext || '{}').webviewSection === 'raw';
let image,
  fit = true,
  scale = 1;
const report = (text) => {
  document.body.textContent = text;
};

function png_blob(source) {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas');
    canvas.width = source.naturalWidth;
    canvas.height = source.naturalHeight;
    canvas.getContext('2d').drawImage(source, 0, 0);
    canvas.toBlob((blob) => {
      canvas.width = canvas.height = 0;
      if (blob) resolve(blob);
      else reject(Error('Could not encode the full image.'));
    }, 'image/png');
  });
}

let copying = false;
async function copy_photo() {
  if (raw) return host.postMessage({ type: 'copyFile' });
  if (copying || !image) return;
  copying = true;
  try {
    // Start the clipboard write in the user gesture, while the original pixels encode.
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png_blob(image) })]);
    host.postMessage({ type: 'imageCopied', ok: true });
  } catch (error) {
    host.postMessage({ type: 'imageCopied', ok: false, error: String(error) });
  } finally {
    copying = false;
  }
}

window.addEventListener('copy', (event) => {
  event.preventDefault();
  void copy_photo();
});

function resize(next, x = innerWidth / 2, y = innerHeight / 2) {
  if (!image) return;
  const before = image.getBoundingClientRect();
  const u = (x - before.left) / before.width;
  const v = (y - before.top) / before.height;
  scale = Math.min(16, Math.max(0.01, next));
  image.classList.toggle('fit', fit);
  const width = image.naturalWidth || image.width;
  image.style.width = fit ? '' : width * scale + 'px';
  image.style.height = 'auto';
  if (fit) return;
  const after = image.getBoundingClientRect();
  scrollBy(after.left + u * after.width - x, after.top + v * after.height - y);
}
function show(element, width, height) {
  image = element;
  document.body.replaceChildren(image);
  resize(1);
  host.postMessage({ type: 'size', width, height });
}
window.addEventListener('message', ({ data: msg }) => {
  if (msg.type === 'copyImage') {
    if (!raw) void copy_photo();
    return;
  }
  if (msg.error) return report(msg.error);
  if (typeof msg.fit === 'boolean') fit = msg.fit;
  if (msg.url) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => show(img, img.naturalWidth, img.naturalHeight);
    img.onerror = () => report('This image could not be opened.');
    img.src = msg.url;
  } else if (msg.data) {
    const { width, height, data } = msg;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return report('Insufficient graphics memory.');
    const rgb = new Uint8Array(data);
    // Convert in strips to avoid a second full-size RGBA allocation.
    for (let y = 0; y < height; y += 128) {
      const strip = context.createImageData(width, Math.min(128, height - y));
      const dst = strip.data;
      for (let i = 0, j = y * width * 3; i < dst.length; i += 4) {
        dst[i] = rgb[j++];
        dst[i + 1] = rgb[j++];
        dst[i + 2] = rgb[j++];
        dst[i + 3] = 255;
      }
      context.putImageData(strip, 0, y);
    }
    show(canvas, width, height);
  } else resize(1);
});
window.addEventListener(
  'wheel',
  (event) => {
    if (!(event.ctrlKey || event.metaKey) || !image) return;
    event.preventDefault();
    const current = image.getBoundingClientRect().width / (image.naturalWidth || image.width);
    fit = false;
    resize(current * Math.exp(-Math.sign(event.deltaY) * 0.15), event.clientX, event.clientY);
  },
  { passive: false }
);
window.addEventListener(
  'keydown',
  (event) => {
    if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === 'c'
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) void copy_photo();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const pan = { ArrowLeft: [-64, 0], ArrowRight: [64, 0], ArrowUp: [0, -64], ArrowDown: [0, 64] };
    if (Object.hasOwn(pan, event.key)) scrollBy(...pan[event.key]);
    else if (event.key === '0' || event.key === '1') {
      fit = event.key === '0';
      resize(1);
    } else if (['PageDown', 'PageUp', 'Delete', 'Backspace'].includes(event.key)) {
      if (!event.repeat) host.postMessage({ type: 'key', key: event.key });
    } else return;
    event.preventDefault();
  },
  true
);
host.postMessage({ type: 'ready' });

let drag;
window.addEventListener('pointerdown', (event) => {
  if (!image || event.button !== 0 || fit) return;
  event.preventDefault();
  image.setPointerCapture(event.pointerId);
  drag = { x: event.clientX, y: event.clientY, left: scrollX, top: scrollY };
});
window.addEventListener('pointermove', (event) => {
  if (drag) scrollTo(drag.left + drag.x - event.clientX, drag.top + drag.y - event.clientY);
});
window.addEventListener('lostpointercapture', () => {
  drag = undefined;
});
