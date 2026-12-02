export const explicitLittleEndian = "1.2.840.10008.1.2.1";
export const implicitLittleEndian = "1.2.840.10008.1.2";

function unsignedWord(value) {
  const data = Buffer.alloc(2);
  data.writeUInt16LE(value);
  return data;
}

function element(tag, vr, value, explicit = true, undefinedLength = false) {
  const data = Buffer.isBuffer(value) ? value : Buffer.from(value, "ascii");
  const padded = data.length % 2 ? Buffer.concat([data, Buffer.from([vr === "UI" || Buffer.isBuffer(value) ? 0 : 32])]) : data;
  const long = ["OB", "OW", "SQ"].includes(vr);
  const header = Buffer.alloc(explicit && long ? 12 : 8);
  header.writeUInt16LE(tag >>> 16);
  header.writeUInt16LE(tag & 0xffff, 2);
  const length = undefinedLength ? 0xffffffff : padded.length;
  if (!explicit) header.writeUInt32LE(length, 4);
  else {
    header.write(vr, 4, "ascii");
    if (long) header.writeUInt32LE(length, 8);
    else header.writeUInt16LE(length, 6);
  }
  return Buffer.concat([header, padded]);
}

export function nativeDicom({
  syntax = explicitLittleEndian, rows = 2, columns = 2, frames = 1,
  bits = 8, stored = bits, signed = 0, photo = "MONOCHROME2",
  samples = [0, 64, 128, 255], transform = [], includeSequence = false
} = {}) {
  const preamble = Buffer.alloc(132);
  preamble.write("DICM", 128, "ascii");
  const pixels = bits === 16 ? Buffer.concat(samples.map(unsignedWord)) : Buffer.from(samples);
  const extra = includeSequence ? [
    element(0x00081111, "SQ", Buffer.alloc(0), true, true),
    element(0xfffee000, "", Buffer.alloc(0), false, true),
    element(0x00081150, "UI", "1.2.840.10008.5.1.4.1.1.7"),
    element(0xfffee00d, "", Buffer.alloc(0), false),
    element(0xfffee0dd, "", Buffer.alloc(0), false)
  ] : [];
  const attrs = [
    [0x00280002, "US", unsignedWord(1)],
    [0x00280004, "CS", photo],
    [0x00280008, "IS", String(frames)],
    [0x00280010, "US", unsignedWord(rows)],
    [0x00280011, "US", unsignedWord(columns)],
    [0x00280100, "US", unsignedWord(bits)],
    [0x00280101, "US", unsignedWord(stored)],
    [0x00280102, "US", unsignedWord(stored - 1)],
    [0x00280103, "US", unsignedWord(signed)],
    ...transform,
    [0x7fe00010, bits === 16 ? "OW" : "OB", pixels]
  ];
  const explicit = syntax !== implicitLittleEndian;
  return Buffer.concat([preamble, element(0x00020010, "UI", syntax), ...extra,
    ...attrs.map(([tag, vr, value]) => element(tag, vr, value, explicit))]);
}
