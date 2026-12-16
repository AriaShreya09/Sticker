import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addOutlineRGBA,
  removeBackgroundRGBA,
  trimTransparentRGBA,
} from './imageProcessing';
import { clampNumber, parseHexColor, sniffMagicBytes } from './validation';

test('sniffMagicBytes detects PNG, GIF89a, JPG, WEBP, MP4, WEBM and rejects bogus bytes', () => {
  assert.equal(
    sniffMagicBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'png',
  );
  assert.equal(
    sniffMagicBytes(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])),
    'gif',
  );
  assert.equal(sniffMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpg');
  assert.equal(
    sniffMagicBytes(
      new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]),
    ),
    'webp',
  );
  assert.equal(
    sniffMagicBytes(new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70])),
    'mp4',
  );
  assert.equal(sniffMagicBytes(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])), 'webm');
  assert.equal(sniffMagicBytes(new Uint8Array([0x4d, 0x5a, 0x90, 0x00])), null); // .exe MZ
});

test('removeBackgroundRGBA removes border background while keeping center subject opaque', () => {
  const w = 16;
  const h = 16;
  const data = new Uint8Array(w * h * 4);

  // Fill white background
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const isCenter = x >= 5 && x <= 10 && y >= 5 && y <= 10;
      data[idx] = isCenter ? 120 : 250;
      data[idx + 1] = isCenter ? 40 : 250;
      data[idx + 2] = isCenter ? 220 : 250;
      data[idx + 3] = 255;
    }
  }

  const res = removeBackgroundRGBA({ data, width: w, height: h }, { tolerance: 30, feather: 0 });
  // Corner pixel must be transparent
  assert.equal(res.data[3], 0);
  // Center pixel must remain opaque
  const centerIdx = (7 * w + 7) * 4;
  assert.equal(res.data[centerIdx + 3], 255);
});

test('trimTransparentRGBA crops to tight non-transparent bounding box', () => {
  const w = 10;
  const h = 10;
  const data = new Uint8Array(w * h * 4);
  const idx = (4 * w + 5) * 4;
  data[idx] = 255;
  data[idx + 3] = 255;

  const trimmed = trimTransparentRGBA({ data, width: w, height: h }, 0);
  assert.equal(trimmed.width, 1);
  assert.equal(trimmed.height, 1);
});

test('addOutlineRGBA expands canvas and paints dilated ring', () => {
  const w = 5;
  const h = 5;
  const data = new Uint8Array(w * h * 4);
  const idx = (2 * w + 2) * 4;
  data[idx] = 20;
  data[idx + 1] = 20;
  data[idx + 2] = 20;
  data[idx + 3] = 255;

  const outlined = addOutlineRGBA({ data, width: w, height: h }, 2, [255, 255, 255]);
  assert.equal(outlined.width, 9);
  assert.equal(outlined.height, 9);
  // Neighboring pixel 1px away from center (4,4) should be white outline
  const adjIdx = (4 * 9 + 3) * 4;
  assert.equal(outlined.data[adjIdx], 255);
  assert.equal(outlined.data[adjIdx + 3], 255);
});

test('clampNumber and parseHexColor behave safely on invalid inputs', () => {
  assert.equal(clampNumber('999', 1, 30, 15), 30);
  assert.equal(clampNumber('abc', 1, 30, 15), 15);
  assert.deepEqual(parseHexColor('#7c3aed'), [124, 58, 237]);
  assert.deepEqual(parseHexColor('bad'), [255, 255, 255]);
});
