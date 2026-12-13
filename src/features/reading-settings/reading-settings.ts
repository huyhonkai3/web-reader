import {
  readStoredJson,
  writeStoredJson,
} from "../../shared/browser-storage/browser-storage"

export type ReadingSettings = {
  version: 1;
  font: "serif" | "sans";
  fontSize: number;
  lineHeight: number;
}

export const fontSizes = [16, 18, 20, 22, 24, 26, 28, 30, 32];
export const lineHeights = [1.5, 1.65, 1.75, 1.9, 2.1];

export const defaultSettings: ReadingSettings = {
  version: 1,
  font: "serif",
  fontSize: 20,
  lineHeight: 1.75,
}

const settingsKey = "reader-web:settings:v1"

export function loadSettings(): ReadingSettings {
  const result = readStoredJson(settingsKey);
  const value = result.kind === "value" ? result.value : undefined;

  if (!value || typeof value !== "object") {
    return defaultSettings
  }

  const { version, font, fontSize, lineHeight } = value as Record<string, unknown>

  if (
    version !== 1 ||
    (font !== "serif" && font !== "sans") ||
    typeof fontSize !== "number" ||
    !fontSizes.includes(fontSize) ||
    typeof lineHeight !== "number" ||
    !lineHeights.includes(lineHeight)
  ) {
    return defaultSettings
  }

  return { version, font, fontSize, lineHeight }
}

export function saveSettings(settings: ReadingSettings): boolean {
  return writeStoredJson(settingsKey, settings)
}
