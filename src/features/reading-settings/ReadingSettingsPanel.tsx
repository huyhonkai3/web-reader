import { useEffect, useRef } from "react"
import type { RefObject } from "react"

import { defaultSettings, fontSizes, lineHeights } from "./reading-settings"
import type { ReadingSettings } from "./reading-settings"

import styles from "./ReadingSettingsPanel.module.css"

type PanelProps = {
  settings: ReadingSettings
  triggerRef: RefObject<HTMLButtonElement | null>
  onChange: (settings: ReadingSettings) => void
  onClose: () => void
}

export function ReadingSettingsPanel({
  settings,
  triggerRef,
  onChange,
  onClose
}: PanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const fontRef = useRef<HTMLSelectElement>(null);

  function closeAndFocusTrigger() {
    onClose()
    triggerRef.current?.focus()
  }

  useEffect(() => {
    fontRef.current?.focus({ preventScroll: true })

    function handlePointerDown(event: PointerEvent) {
      const { target } = event

      if (
        target instanceof Node &&
        !panelRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      ) {
        onClose()
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault()
        onClose()
        triggerRef.current?.focus()
      }
    }

    document.addEventListener("pointerdown", handlePointerDown)
    document.addEventListener("keydown", handleKeyDown)

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown)
      document.removeEventListener("keydown", handleKeyDown)
    }
  }, [onClose, triggerRef])

  return (
    <section
      aria-labelledby="reading-settings-title"
      className={styles.panel}
      id="reading-settings"
      ref={panelRef}
    >
      <h2 id="reading-settings-title">Cài đặt chữ</h2>
      <label>
        Font chữ
        <select
          ref={fontRef}
          value={settings.font}
          onChange={(event) => onChange({
            ...settings,
            font: event.target.value === "sans" ? "sans" : "serif"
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
            fontSize: Number(event.target.value)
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
            lineHeight: Number(event.target.value)
          })}
        >
          {lineHeights.map((height) => <option key={height}>{height}</option>)}
        </select>
      </label>
      <button type="button" onClick={() => onChange(defaultSettings)}>
        Đặt lại mặc định
      </button>
      <button type="button" onClick={closeAndFocusTrigger}>Đóng cài đặt</button>
    </section>
  )
}
