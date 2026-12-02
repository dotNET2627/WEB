const EXPLICIT_LE = "1.2.840.10008.1.2.1";
const IMPLICIT_LE = "1.2.840.10008.1.2";
const UNDEFINED_LENGTH = 0xffffffff;
const PIXEL_DATA = 0x7fe00010;
const SHORT_VR = new Set(["AE", "AS", "AT", "CS", "DA", "DS", "DT", "FD", "FL", "IS", "LO", "LT", "PN", "SH", "SL", "SS", "ST", "TM", "UI", "UL", "US"]);
const DISPLAY_TAGS = new Set([
  0x00280002, 0x00280004, 0x00280008, 0x00280010, 0x00280011, 0x00280030, 0x00280034,
  0x00280100, 0x00280101, 0x00280102, 0x00280103, 0x00280120, 0x00280121,
  0x00281050, 0x00281051, 0x00281052, 0x00281053, 0x00281056, 0x00283010, 0x20500020, PIXEL_DATA
]);
const decoder = new TextDecoder();

interface Element {
  tag: number;
  offset: number;
  length: number;
}

type WindowFunction = "LINEAR" | "LINEAR_EXACT" | "SIGMOID";

export interface DicomWindow {
  center: number;
  width: number;
}

export interface NativeDicom {
  rows: number;
  columns: number;
  frames: number;
  aspectRatio: number;
  defaultWindow: DicomWindow;
  windowFunction: WindowFunction;
  renderFrame(frame: number, window: DicomWindow, rgba: Uint8ClampedArray): void;
}

function malformed(): never {
  throw new Error("Tệp DICOM không hợp lệ hoặc dữ liệu ảnh bị thiếu.");
}

function textValue(bytes: Uint8Array, element: Element) {
  if (element.length > 1024) malformed();
  return decoder.decode(bytes.subarray(element.offset, element.offset + element.length)).replace(/\0+$/, "").trim();
}

function readElement(view: DataView, offset: number, explicit: boolean): Element {
  if (offset + 8 > view.byteLength) malformed();
  const group = view.getUint16(offset, true);
  const tag = group * 0x10000 + view.getUint16(offset + 2, true);
  const dataOffset = offset + 8;
  let length: number;
  let valueOffset = dataOffset;
  if (explicit && group !== 0xfffe) {
    const vr = String.fromCharCode(view.getUint8(offset + 4), view.getUint8(offset + 5));
    if (!/^[A-Z]{2}$/.test(vr)) malformed();
    if (SHORT_VR.has(vr)) {
      length = view.getUint16(offset + 6, true);
    } else {
      if (offset + 12 > view.byteLength || view.getUint16(offset + 6) !== 0) malformed();
      length = view.getUint32(dataOffset, true);
      valueOffset += 4;
    }
  } else {
    length = view.getUint32(offset + 4, true);
  }
  if (length !== UNDEFINED_LENGTH && (length % 2 || valueOffset + length > view.byteLength)) malformed();
  return { tag, offset: valueOffset, length };
}

function skipSequence(view: DataView, offset: number, explicit: boolean) {
  // Undefined-length sequence and item delimiters use ordinary 32-bit length headers.
  const delimiters = [0xfffee0dd];
  while (delimiters.length) {
    const element = readElement(view, offset, explicit);
    offset = element.offset;
    if (element.tag === 0xfffee00d || element.tag === 0xfffee0dd) {
      if (element.length !== 0 || element.tag !== delimiters.pop()) malformed();
    } else if (element.length === UNDEFINED_LENGTH) {
      if (delimiters.length >= 64) malformed();
      delimiters.push(element.tag === 0xfffee000 ? 0xfffee00d : 0xfffee0dd);
    } else {
      offset += element.length;
    }
  }
  return offset;
}

function normalizedGray(value: number, { center, width }: DicomWindow, fn: WindowFunction) {
  if (fn === "SIGMOID") return 1 / (1 + Math.exp(-4 * (value - center) / width));
  const relative = fn === "LINEAR_EXACT"
    ? (value - center) / width + 0.5
    : width === 1
      ? Number(value > center - 0.5)
      : (value - (center - 0.5)) / (width - 1) + 0.5;
  return Math.max(0, Math.min(1, relative));
}

export function readNativeDicom(buffer: ArrayBuffer): NativeDicom {
  const bytes = new Uint8Array(buffer);
  if (buffer.byteLength < 140 || buffer.byteLength > 15 * 1024 * 1024 ||
      String.fromCharCode(...bytes.subarray(128, 132)) !== "DICM") {
    throw new Error("Tệp cần có phần đầu DICOM Part 10 và dung lượng tối đa 15 MB.");
  }

  const view = new DataView(buffer);
  let offset = 132;
  let syntax = "";
  while (offset + 8 <= bytes.length && view.getUint16(offset, true) === 2) {
    const element = readElement(view, offset, true);
    if (element.length === UNDEFINED_LENGTH) malformed();
    if (element.tag === 0x00020010) syntax = textValue(bytes, element);
    offset = element.offset + element.length;
  }
  if (syntax !== EXPLICIT_LE && syntax !== IMPLICIT_LE) {
    throw new Error("Trình xem hỗ trợ phim xám DICOM Little Endian không nén. Tệp này dùng mã hóa khác.");
  }

  const explicit = syntax === EXPLICIT_LE;
  const attributes = new Map<number, Element>();
  while (offset < bytes.length) {
    const element = readElement(view, offset, explicit);
    if (element.tag >>> 16 === 0xfffe) malformed();
    if (element.tag === 0x52009229 || element.tag === 0x52009230 || element.tag === 0x00283000 || element.tag === 0x20500010) {
      throw new Error("Bộ phim dùng thông số hiển thị mở rộng theo bộ ảnh. Hãy mở bằng trình xem DICOM chuyên dụng.");
    }
    if (element.length === UNDEFINED_LENGTH) {
      if (element.tag === PIXEL_DATA) malformed();
      offset = skipSequence(view, element.offset, explicit);
    } else {
      offset = element.offset + element.length;
    }
    if (DISPLAY_TAGS.has(element.tag)) attributes.set(element.tag, element);
    if (element.tag === PIXEL_DATA) break;
  }

  const readWord = (tag: number) => {
    const element = attributes.get(tag);
    return element?.length === 2 ? view.getUint16(element.offset, true) : malformed();
  };
  const readText = (tag: number) => {
    const element = attributes.get(tag);
    return element ? textValue(bytes, element) : "";
  };
  const readNumbers = (tag: number) => readText(tag).split("\\").map((value) => value.trim() ? Number(value) : NaN);
  const rows = readWord(0x00280010);
  const columns = readWord(0x00280011);
  const samples = readWord(0x00280002);
  const bits = readWord(0x00280100);
  const stored = readWord(0x00280101);
  const highBit = readWord(0x00280102);
  const signed = readWord(0x00280103);
  const photo = readText(0x00280004);
  const shape = readText(0x20500020);
  if (samples !== 1 || (photo !== "MONOCHROME1" && photo !== "MONOCHROME2") ||
    (bits !== 8 && bits !== 16) || (shape && shape !== "IDENTITY" && shape !== "INVERSE")) {
    throw new Error("Trình xem hỗ trợ phim xám DICOM 8 hoặc 16 bit.");
  }

  const frames = Number(readText(0x00280008) || 1);
  const pixels = attributes.get(PIXEL_DATA);
  const pixelCount = rows * columns;
  const frameBytes = pixelCount * (bits / 8);
  const expectedBytes = frameBytes * frames;
  if (!rows || !columns || rows > 8192 || columns > 8192 ||
    !pixels || pixels.length !== expectedBytes + (expectedBytes % 2) ||
    !Number.isSafeInteger(frames) || frames < 1 ||
    stored < 1 || stored > bits || highBit + 1 < stored || highBit >= bits || (signed !== 0 && signed !== 1)) malformed();

  const [columnCenter] = readNumbers(0x00281050);
  const [columnWidth] = readNumbers(0x00281051);
  const [slope] = attributes.has(0x00281053) ? readNumbers(0x00281053) : [1];
  const [intercept] = attributes.has(0x00281052) ? readNumbers(0x00281052) : [0];
  if (!Number.isFinite(slope) || !Number.isFinite(intercept) || slope === 0) malformed();
  const steps = 2 ** stored;
  const a = (signed ? -steps / 2 : 0) * slope + intercept;
  const b = (signed ? steps / 2 - 1 : steps - 1) * slope + intercept;
  const span = Math.abs(b - a);
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(span)) malformed();

  const fn = readText(0x00281056) || "LINEAR";
  if (fn !== "LINEAR" && fn !== "LINEAR_EXACT" && fn !== "SIGMOID")
    throw new Error("Tệp sử dụng hàm ánh xạ thang xám chưa được hỗ trợ.");
  const validWindow = Number.isFinite(columnCenter) && Number.isFinite(columnWidth) &&
    (fn === "LINEAR" ? columnWidth >= 1 : columnWidth > 0);
  if (!validWindow && attributes.has(0x00283010))
    throw new Error("Tệp sử dụng bảng tra mức xám chưa được hỗ trợ.");

  const [rowSpacing, columnSpacing] = readNumbers(0x00280030);
  const [rowAspect, columnAspect] = readNumbers(0x00280034);
  const spacingRatio = columnSpacing / rowSpacing;
  const pixelRatio = columnAspect / rowAspect;
  const ratio = Number.isFinite(spacingRatio) && spacingRatio > 0 ? spacingRatio
    : Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1;
  const aspectRatio = columns * ratio / rows;
  if (!Number.isFinite(aspectRatio) || aspectRatio <= 0) malformed();
  const windowFunction = validWindow ? fn : "LINEAR_EXACT";
  const inverted = shape ? shape === "INVERSE" : photo === "MONOCHROME1";
  const shift = highBit + 1 - stored;
  const paddingValue = (tag: number) => {
    const element = attributes.get(tag);
    if (!element) return undefined;
    if (element.length !== 2) malformed();
    return signed ? view.getInt16(element.offset, true) : view.getUint16(element.offset, true);
  };
  const padding = paddingValue(0x00280120);
  const paddingLimit = paddingValue(0x00280121) ?? padding;
  const paddingRange = padding === undefined || paddingLimit === undefined
    ? undefined : [Math.min(padding, paddingLimit), Math.max(padding, paddingLimit)];

  return {
    rows, columns, frames, aspectRatio, windowFunction,
    defaultWindow: validWindow ? { center: columnCenter, width: columnWidth } : {
      center: a / 2 + b / 2, width: Math.max(Number.EPSILON, span)
    },
    renderFrame(frame, window, rgba) {
      if (!Number.isInteger(frame) || frame < 0 || frame >= frames || rgba.length !== pixelCount * 4 ||
          !Number.isFinite(window.center) || !Number.isFinite(window.width) ||
          (windowFunction === "LINEAR" ? window.width < 1 : window.width <= 0))
        throw new RangeError("Khung ảnh DICOM không hợp lệ.");
      let position = pixels.offset + frame * frameBytes;
      for (let i = 0; i < pixelCount; i++) {
        const raw = bits === 8 ? bytes[position++] : view.getUint16(position, true);
        if (bits === 16) position += 2;
        const sample = (raw >>> shift) & (steps - 1);
        const storedValue = signed && sample >= steps / 2 ? sample - steps : sample;
        const value = storedValue * slope + intercept;
        const gray = normalizedGray(value, window, windowFunction);
        const isPadding = paddingRange && storedValue >= paddingRange[0] && storedValue <= paddingRange[1];
        const intensity = isPadding ? 0 : Math.round((inverted ? 1 - gray : gray) * 255);
        const target = i * 4;
        rgba[target] = intensity;
        rgba[target + 1] = intensity;
        rgba[target + 2] = intensity;
        rgba[target + 3] = 255;
      }
    }
  };
}
