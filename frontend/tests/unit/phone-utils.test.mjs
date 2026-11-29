import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeVietnamesePhone,
  validateVietnamesePhone,
  maskPhoneDisplay
} from "../../src/lib/phone-utils.ts";

test("Chuẩn hóa & Xác thực số điện thoại di động Việt Nam (+84)", async (t) => {
  await t.test("Chuẩn hóa các định dạng nhập liệu khác nhau về chuẩn 10 chữ số", () => {
    assert.equal(normalizeVietnamesePhone("+84912345678"), "0912345678");
    assert.equal(normalizeVietnamesePhone("84912345678"), "0912345678");
    assert.equal(normalizeVietnamesePhone("0912 345 678"), "0912345678");
    assert.equal(normalizeVietnamesePhone("0912-345-678"), "0912345678");
    assert.equal(normalizeVietnamesePhone("+84 987.654.321"), "0987654321");
  });

  await t.test("Chấp nhận tất cả các đầu số di động hợp lệ (03x, 05x, 07x, 08x, 09x)", () => {
    const validPhones = [
      "0321234567",
      "0561234567",
      "0701234567",
      "0811234567",
      "0901234567"
    ];
    for (const phone of validPhones) {
      const res = validateVietnamesePhone(phone);
      assert.equal(res.isValid, true, `Số ${phone} phải hợp lệ`);
      assert.equal(res.normalizedPhone, phone);
    }
  });

  await t.test("Từ chối số điện thoại không hợp lệ (sai độ dài, sai đầu số, ký tự lạ)", () => {
    const invalidPhones = [
      "",
      "0123456789", // Đầu 01x cũ (đã đổi sang 08x/03x/07x)
      "091234567", // 9 số
      "09123456789", // 11 số
      "02438257888", // Số cố định Hà Nội
      "abcdefghij"
    ];
    for (const phone of invalidPhones) {
      const res = validateVietnamesePhone(phone);
      assert.equal(res.isValid, false, `Số ${phone} phải bị từ chối`);
      assert.ok(res.errorMessage);
    }
  });

  await t.test("Ẩn bảo mật số điện thoại (masking) hiển thị cho bệnh nhân", () => {
    const masked = maskPhoneDisplay("0912345678");
    assert.equal(masked, "0912 *** 678");
    assert.equal(maskPhoneDisplay(""), "");
  });
});
