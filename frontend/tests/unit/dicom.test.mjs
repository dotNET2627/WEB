import assert from "node:assert/strict";
import test from "node:test";
import { readNativeDicom } from "../../src/lib/dicom.ts";
import { implicitLittleEndian, nativeDicom } from "../fixtures/native-dicom.mjs";

function read(fixture) {
  return readNativeDicom(Uint8Array.from(fixture).buffer);
}

function render(image, frame = 0, window = image.defaultWindow) {
  const rgba = new Uint8ClampedArray(image.rows * image.columns * 4);
  image.renderFrame(frame, window, rgba);
  return Array.from(rgba.filter((_, index) => index % 4 === 0));
}

test("Native explicit little-endian frames retain 8-bit grayscale and skip nested sequences", () => {
  const image = read(nativeDicom({ includeSequence: true }));
  assert.deepEqual(render(image), [0, 64, 128, 255]);
  assert.throws(() => render(image, 1), RangeError);
});

test("Implicit little-endian MONOCHROME1 with a padded final byte", () => {
  const image = read(nativeDicom({
    syntax: implicitLittleEndian, photo: "MONOCHROME1", rows: 1, columns: 3, samples: [0, 128, 255]
  }));
  assert.deepEqual(render(image), [255, 127, 0]);
});

test("Signed 12-bit samples use rescale and the selected frame's native pixel data", () => {
  const image = read(nativeDicom({
    frames: 2, bits: 16, stored: 12, signed: 1,
    samples: [0x0fff, 0, 1, 2, 2, 1, 0, 0x0fff],
    transform: [
      [0x00280030, "DS", "1\\2"],
      [0x00281050, "DS", "-9\\-1"],
      [0x00281051, "DS", "6\\8"],
      [0x00281052, "DS", "-10"],
      [0x00281053, "DS", "2"],
      [0x00281056, "CS", "LINEAR_EXACT"]
    ]
  }));
  assert.equal(image.aspectRatio, 2);
  assert.deepEqual(render(image), [0, 85, 170, 255]);
  assert.deepEqual(render(image, 1), [255, 170, 85, 0]);
});

test("Invalid, truncated and compressed files fail without displaying a frame", () => {
  assert.throws(() => read(nativeDicom().subarray(0, -2)), /dữ liệu ảnh bị thiếu/);
  assert.throws(() => read(nativeDicom({ syntax: "1.2.840.10008.1.2.4.90" })), /không nén/);
  assert.throws(() => read(nativeDicom({ frames: 2 })), /dữ liệu ảnh bị thiếu/);
});
