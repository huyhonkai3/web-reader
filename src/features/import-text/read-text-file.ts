export type TextDocument = {
  id: string
  displayName: string
  text: string
}

export type ImportErrorCode = | "INVALID_EXTENSION" | "EMPTY_TEXT" | "INVALID_ENCODING" | "READ_FAILED"

type ImportResult = | { ok: true; document: TextDocument } | { ok: false; code: ImportErrorCode }

// Đọc một tệp TXT UTF-8 và nhận diện phiên bản theo byte gốc.
export async function readTextFile(file: File): Promise<ImportResult> {
  if (!file.name.toLowerCase().endsWith(".txt")) {
    return { ok: false, code: "INVALID_EXTENSION" }
  }

  let bytes: ArrayBuffer;

  try {
    bytes = await file.arrayBuffer()
  } catch {
    return { ok: false, code: "READ_FAILED"}
  }

  let text: string;

  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return { ok: false, code: "INVALID_ENCODING" }
  }

  // Chuẩn hóa ký tự xuống dòng Windows (CRLF) thành LF.
  text = text.replace(/\r\n/g, "\n");

  if (text.trim().length === 0) {
    return { ok: false, code: "EMPTY_TEXT" };
  }

  try {
    // Dùng byte gốc để phân biệt các phiên bản có BOM hoặc kiểu xuống dòng khác nhau.
    const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes)
    const hex = Array.from(
      new Uint8Array(digest),
      (byte) => byte.toString(16).padStart(2, "0")
    ).join("")

    return {
      ok: true,
      document: { id: `sha256:${hex}`, displayName: file.name, text }
    }
  } catch {
    return { ok: false, code: "READ_FAILED"}
  }
}
