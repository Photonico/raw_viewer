import { spawn } from 'node:child_process';
import { parse } from 'exifr';

export type Tags = Record<string, unknown>;
export const raw_pattern = /\.(arw|cr[23]|nef|raf|dng|3fr)$/i;

export async function read_tags(path: string): Promise<Tags> {
  return (await parse(path, { reviveValues: false, gps: false })) ?? {};
}

export function fields(tags: Tags): [string, string][] {
  const rows: [string, string][] = [];
  for (const [key, label] of Object.entries({
    Make: 'Make',
    Model: 'Camera',
    LensModel: 'Lens',
    DateTimeOriginal: 'Captured',
    ISO: 'ISO',
    FNumber: 'Aperture',
    ExposureTime: 'Shutter',
    FocalLength: 'Focal length'
  })) {
    const value = tags[key];
    if (typeof value === 'string' && value.trim()) rows.push([label, value.trim()]);
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) continue;
    const text =
      key === 'ExposureTime'
        ? (value <= 0.25 ? '1/' + Math.round(1 / value) : String(value)) + ' s'
        : key === 'FNumber'
          ? 'f/' + value
          : key === 'FocalLength'
            ? value + ' mm'
            : String(value);
    rows.push([label, text]);
  }
  return rows;
}

export function decode(binary: string, file: string, signal: AbortSignal) {
  return new Promise<{ tags: Tags; data: ArrayBuffer }>((resolve, reject) => {
    const child = spawn(binary, [file], { signal, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let header = Buffer.alloc(0),
      tags: Tags = {},
      data: ArrayBuffer | undefined;
    let offset = 0,
      error = '';
    child.on('error', reject);
    child.stderr.on('data', (chunk) => {
      if (error.length < 1024) error += chunk;
    });
    child.stdout.on('data', (chunk: Buffer) => {
      try {
        if (!data) {
          header = Buffer.concat([header, chunk]);
          const newline = header.indexOf(10);
          if (newline < 0 && header.length < 65536) return;
          if (newline < 0) throw Error('Invalid decoder header');
          tags = JSON.parse(header.toString('utf8', 0, newline));
          const length = Number(tags.width) * Number(tags.height) * 3;
          if (!Number.isSafeInteger(length) || length <= 0 || length > 600_000_000)
            throw Error('Invalid image size');
          data = new ArrayBuffer(length);
          chunk = header.subarray(newline + 1);
        }
        new Uint8Array(data, offset, chunk.length).set(chunk);
        offset += chunk.length;
      } catch (err) {
        child.kill();
        reject(err);
      }
    });
    child.on('close', (code) => {
      if (code !== 0 || !data || offset !== data.byteLength) reject(Error(error || 'Incomplete RAW image'));
      else resolve({ tags, data });
    });
  });
}

// Cache decoded pixels only. A changed file must never reuse its previous EXIF.
export class photo_cache {
  private readonly entries = new Map<string, Awaited<ReturnType<typeof decode>>>();
  private bytes = 0;
  constructor(private readonly limit = 256 * 1024 * 1024) {}
  async load(binary: string, path: string, signal: AbortSignal) {
    const stat = await import('node:fs/promises').then((fs) => fs.stat(path));
    signal.throwIfAborted();
    const key = JSON.stringify([path, stat.size, stat.mtimeMs, stat.ctimeMs]);
    const found = this.entries.get(key);
    if (found) {
      this.entries.delete(key);
      this.entries.set(key, found);
      return found;
    }
    const result = await decode(binary, path, signal);
    signal.throwIfAborted();
    if (result.data.byteLength <= this.limit && !this.entries.has(key)) {
      this.entries.set(key, result);
      this.bytes += result.data.byteLength;
      for (const [id, entry] of this.entries) {
        if (this.bytes <= this.limit) break;
        this.entries.delete(id);
        this.bytes -= entry.data.byteLength;
      }
    }
    return result;
  }
}
