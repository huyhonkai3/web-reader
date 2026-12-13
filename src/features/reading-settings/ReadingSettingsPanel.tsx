import type { RefObject } from "react";

import { defaultSettings, fontSizes, lineHeights } from "./reading-settings";
import type { ReadingSettings } from "./reading-settings";

import styles from "./ReadingSettingsPanel.module.css";

type PanelProps = {
  id: string;
  open: boolean;
  settings: ReadingSettings;
  panelRef: RefObject<HTMLElement | null>;
  fontRef: RefObject<HTMLSelectElement | null>;
  onChange: (settings: ReadingSettings) => void;
  onClose: () => void;
};

export function ReadingSettingsPanel({
  id,
  open,
  settings,
  panelRef,
  fontRef,
  onChange,
  onClose,
}: PanelProps) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className={styles.panel}
      hidden={!open}
      id={id}
      inert={!open}
      ref={panelRef}
    >
      <h2 id={`${id}-title`}>Cài đặt chữ</h2>
      <label>
        Font chữ
        <select
          ref={fontRef}
          value={settings.font}
          onChange={(event) => onChange({
            ...settings,
            font: event.target.value === "sans" ? "sans" : "serif",
          })}
        >
          <option value="serif">Noto Serif</option>
          <option value="sans">Noto Sans</option>
        </select>
      </label>
      <label>
        Cỡ chữ
        <select
          value={settings.fontSize}
          onChange={(event) => onChange({
            ...settings,
            fontSize: Number(event.target.value),
          })}
        >
          {fontSizes.map((size) => <option key={size} value={size}>{size} px</option>)}
        </select>
      </label>
      <label>
        Giãn dòng
        <select
          value={settings.lineHeight}
          onChange={(event) => onChange({
            ...settings,
            lineHeight: Number(event.target.value),
          })}
        >
          {lineHeights.map((height) => <option key={height} value={height}>{height}</option>)}
        </select>
      </label>
      <button type="button" onClick={() => onChange(defaultSettings)}>
        Đặt lại mặc định
      </button>
      <button type="button" onClick={onClose}>Đóng cài đặt</button>
    </section>
  );
}
