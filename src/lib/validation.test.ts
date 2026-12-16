import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBytes,
  formatTimeSec,
  truncateMiddle,
  validateFileMeta,
} from './validation';

test('validateFileMeta rejects zero-byte and unsupported files', () => {
  const empty = validateFileMeta({ name: 'empty.png', size: 0 }, new Uint8Array(0));
  assert.equal(empty.ok, false);
  assert.equal(empty.errorCode, 'CORRUPT_FILE');

  const exe = validateFileMeta(
    { name: 'bad.png', size: 1024 },
    new Uint8Array([0x4d, 0x5a, 0x90, 0x00]),
  );
  assert.equal(exe.ok, false);
  assert.equal(exe.errorCode, 'UNSUPPORTED_TYPE');
});

test('validateFileMeta enforces tool-specific kind and byte caps', () => {
  const gifHeader = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
  const validGif = validateFileMeta({ name: 'anim.gif', size: 1024 * 500 }, gifHeader, [
    'gif',
  ]);
  assert.equal(validGif.ok, true);
  assert.equal(validGif.kind, 'gif');

  const wrongKind = validateFileMeta({ name: 'anim.gif', size: 1024 }, gifHeader, ['mp4']);
  assert.equal(wrongKind.ok, false);
  assert.equal(wrongKind.errorCode, 'UNSUPPORTED_TYPE');

  const hugeGif = validateFileMeta(
    { name: 'huge.gif', size: 30 * 1024 * 1024 },
    gifHeader,
    ['gif'],
  );
  assert.equal(hugeGif.ok, false);
  assert.equal(hugeGif.errorCode, 'FILE_TOO_LARGE');
});

test('formatting helpers render human-readable values', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatTimeSec(65.4), '1:05.4');
  assert.equal(truncateMiddle('very_long_sticker_filename_test.png', 16), 'very_l...st.png');
});
