import {
  readStoredJson,
  writeStoredJson,
} from "../../shared/browser-storage/browser-storage";

import type { TextDocument } from "../import-text/read-text-file";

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

export function loadProgress({ id, text }: TextDocument): number {
  const value = readStoredJson(`reader-web:progress:v1:${id}`);

  if (!value || typeof value !== "object") {
    return 0;
  }

  const { version, offset } = value as Record<string, unknown>;

  if (
    version !== 1 ||
    typeof offset !== "number" ||
    !Number.isInteger(offset) ||
    offset < 0 ||
    offset > text.length ||
    normalizeOffset(text, offset) !== offset
  ) {
    return 0;
  }

  return offset;
}

export function saveProgress(id: string, offset: number): boolean {
  return writeStoredJson(`reader-web:progress:v1:${id}`, { version: 1, offset });
}
