import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_MEDICAL_IMAGE_BYTES,
  formatFileSize,
  normalizeMedicalImageFile,
  validateMedicalImageFile
} from "../../src/lib/treatment-images.ts";

test("Chấp nhận ảnh JPG/PNG và tự chuẩn hóa loại tệp DICOM", () => {
  assert.deepEqual(validateMedicalImageFile({ name: "anh.png", type: "image/png", size: 1024 }), {
    ok: true,
    type: "image/png"
  });
  assert.deepEqual(validateMedicalImageFile({ name: "panorama.DCM", type: "", size: 1024 }), {
    ok: true,
    type: "application/dicom"
  });

  const normalized = normalizeMedicalImageFile(new File(["data"], "phim.dicom", { type: "" }));
  assert.equal(normalized.type, "application/dicom");
  assert.equal(normalized.name, "phim.dicom");
});

test("Từ chối tệp sai định dạng, tệp rỗng hoặc quá 15 MB", () => {
  assert.equal(validateMedicalImageFile({ name: "ghi-chu.txt", type: "text/plain", size: 10 }).ok, false);
  assert.equal(validateMedicalImageFile({ name: "anh.png", type: "image/png", size: 0 }).ok, false);
  assert.equal(
    validateMedicalImageFile({ name: "anh.png", type: "image/png", size: MAX_MEDICAL_IMAGE_BYTES + 1 }).ok,
    false
  );
  assert.throws(() => normalizeMedicalImageFile(new File(["x"], "tai-lieu.pdf", { type: "application/pdf" })));
});

test("Định dạng dung lượng tệp dễ đọc", () => {
  assert.equal(formatFileSize(512), "512 B");
  assert.equal(formatFileSize(2048), "2 KB");
  assert.equal(formatFileSize(15 * 1024 * 1024), "15 MB");
});
