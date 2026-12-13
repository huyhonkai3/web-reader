export type TextDocument = {
  id: string;
  displayName: string;
  text: string;
};

export type ImportErrorCode = "INVALID_EXTENSION" | "EMPTY_TEXT" | "INVALID_ENCODING" | "READ_FAILED";

type ImportResult = { ok: true; document: TextDocument } | { ok: false; code: ImportErrorCode };
type FileResult = ({ ok: true; document: TextDocument; source: Blob }) | Extract<ImportResult, { ok: false }>;

// Đọc và giữ bản sao của đúng byte đã xác minh để giao dịch không phụ thuộc tệp trên đĩa.
export async function readTextFile(file: File): Promise<FileResult> {
  if (!file.name.toLowerCase().endsWith(".txt")) return { ok: false, code: "INVALID_EXTENSION" };

  try {
    const bytes = await file.arrayBuffer();
    const result = await decodeText(bytes, file.name);
    return result.ok ? { ...result, source: new Blob([bytes]) } : result;
  } catch {
    return { ok: false, code: "READ_FAILED" };
  }
}

export async function readTextSource(blob: Blob, displayName: string): Promise<ImportResult> {
  try {
    return await decodeText(await blob.arrayBuffer(), displayName);
  } catch {
    return { ok: false, code: "READ_FAILED" };
  }
}

// Dùng cùng bộ giải mã và định danh cho tệp đã chọn và bản sao trong kho.
async function decodeText(bytes: ArrayBuffer, displayName: string): Promise<ImportResult> {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { ok: false, code: "INVALID_ENCODING" };
  }

  // Chuẩn hóa CRLF cho trình đọc và giữ nguyên byte đầu vào để băm.
  text = text.replace(/\r\n/g, "\n");
  if (text.trim().length === 0) return { ok: false, code: "EMPTY_TEXT" };

  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return { ok: true, document: { id: `sha256:${hex}`, displayName, text } };
}
