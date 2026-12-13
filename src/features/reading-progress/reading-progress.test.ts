import { describe, expect, it } from "vitest";

import { isValidOffset, parsePosition } from "./reading-progress";

describe("đọc vị trí UTF-16 từ kho", () => {
  const text = "A\n😊B";

  it.each([0, 2, 4, 5])("chấp nhận offset %d tại ranh giới ký tự", (offset) => {
    expect(parsePosition(text, { version: 1, offset })).toEqual({ kind: "position", offset });
  });

  it.each([-1, 3, 6, 4.5, "4", undefined])("từ chối offset %j", (offset) => {
    expect(isValidOffset(text, offset)).toBe(false);
    expect(parsePosition(text, { version: 1, offset })).toEqual({ kind: "invalid" });
  });

  it("phân biệt dữ liệu hỏng và phiên bản mới hơn", () => {
    expect(parsePosition(text, null)).toEqual({ kind: "invalid" });
    expect(parsePosition(text, { version: 2, offset: 4 })).toEqual({ kind: "unsupported" });
  });
});
