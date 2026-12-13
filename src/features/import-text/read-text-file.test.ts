import { expect, it, vi } from "vitest";

import { readTextFile } from "./read-text-file";

it.each(["\n", "\r\n", "\uFEFF\r\n"])(
  "giữ nội dung tiếng Việt và dòng trống với mẫu xuống dòng %j",
  async (sample) => {
    const hasBom = sample.startsWith("\uFEFF");
    const newline = hasBom ? sample.slice(1) : sample;
    const text = "  Truyện đã mở.\n\n<strong>Nguyễn</strong>\n";
    const raw = (hasBom ? "\uFEFF" : "") + text.replaceAll("\n", newline);

    const result = await readTextFile(new File([raw], "Truyện.TXT"));

    expect(result).toEqual({
      ok: true,
      source: expect.any(Blob),
      document: {
        id: expect.stringMatching(/^sha256:[0-9a-f]{64}$/),
        displayName: "Truyện.TXT",
        text,
      },
    });
    if (result.ok) {
      expect(new Uint8Array(await result.source.arrayBuffer())).toEqual(new TextEncoder().encode(raw));
    }
  },
);

it.each([
  { name: "truyen.csv", bytes: "Truyện", code: "INVALID_EXTENSION" },
  { name: "rong.txt", bytes: "", code: "EMPTY_TEXT" },
  { name: "trang.txt", bytes: "\uFEFF \t\r\n", code: "EMPTY_TEXT" },
  {
    name: "loi.txt",
    bytes: new Uint8Array([0xc3, 0x28]),
    code: "INVALID_ENCODING",
  },
])("trả lỗi $code cho $name", async ({ name, bytes, code }) => {
  await expect(readTextFile(new File([bytes], name))).resolves.toEqual({
    ok: false,
    code,
  });
});

it("trả lỗi đọc chung khi không đọc được byte", async () => {
  const file = new File(["Truyện"], "truyen.txt");
  vi.spyOn(file, "arrayBuffer").mockRejectedValue(new Error("Read failed"));

  await expect(readTextFile(file)).resolves.toEqual({
    ok: false,
    code: "READ_FAILED",
  });
});

it("trả lỗi đọc chung khi Web Crypto không tính được định danh", async () => {
  const digest = vi.spyOn(globalThis.crypto.subtle, "digest");
  digest.mockRejectedValueOnce(new Error("Digest failed"));

  try {
    await expect(
      readTextFile(new File(["Truyện"], "truyen.txt")),
    ).resolves.toEqual({ ok: false, code: "READ_FAILED" });
  } finally {
    digest.mockRestore();
  }
});

it("nhận diện byte gốc, giữ định danh khi đổi tên và tách các bản sửa", async () => {
  const files = [
    new File(["abc"], "a.txt"),
    new File(["abc"], "doi-ten.txt", { lastModified: 0 }),
    new File(["abd"], "a.txt"),
    new File(["\uFEFFabc"], "a.txt"),
  ];
  const results = await Promise.all(files.map(readTextFile));
  const ids = results.map((result) => result.ok ? result.document.id : null);

  expect(ids[0]).toBe(
    "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  expect(ids[1]).toBe(ids[0]);
  expect(new Set([ids[0], ids[2], ids[3]]).size).toBe(3);
  expect(ids).not.toContain(null);
});
