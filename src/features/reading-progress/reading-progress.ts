import { readStoredJson } from "../../shared/browser-storage/browser-storage";

// Đưa offset nằm giữa một cặp surrogate về đầu ký tự.
export function normalizeOffset(text: string, offset: number): number {
  const previous = text.charCodeAt(offset - 1);
  const current = text.charCodeAt(offset);

  if (
    previous >= 0xd800 && previous <= 0xdbff &&
    current >= 0xdc00 && current <= 0xdfff
  ) {
    return offset - 1;
  }

  return offset;
}

export function isValidOffset(text: string, offset: unknown): offset is number {
  return typeof offset === "number" && Number.isInteger(offset) &&
    offset >= 0 && offset <= text.length && normalizeOffset(text, offset) === offset;
}

export function legacyKey(id: string): string {
  return `reader-web:progress:v1:${id}`;
}

export function parsePosition(text: string, value: unknown) {
  if (!value || typeof value !== "object") {
    return { kind: "invalid" } as const;
  }

  const row = value as Record<string, unknown>;
  if (typeof row.version === "number" && row.version > 1) {
    return { kind: "unsupported" } as const;
  }

  if (row.version !== 1 || !isValidOffset(text, row.offset)) {
    return { kind: "invalid" } as const;
  }

  return { kind: "position", offset: row.offset } as const;
}

export function readLegacyPosition(id: string, text: string) {
  const result = readStoredJson(legacyKey(id));
  return result.kind === "value" ? parsePosition(text, result.value) : result;
}
