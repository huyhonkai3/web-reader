import { useCallback, useLayoutEffect, useRef, useState } from "react"
import type { CSSProperties, MouseEvent, ReactNode, RefObject } from "react"

import type { TextDocument } from "../import-text/read-text-file"
import { ReadingSettingsPanel } from "../reading-settings/ReadingSettingsPanel"
import type { ReadingSettings } from "../reading-settings/reading-settings"
import { useReadingPosition } from "./useReadingPosition"

import styles from "./ReaderContent.module.css"

type ReaderContentProps = {
  readingDocument: TextDocument
  settings: ReadingSettings
  onSettingsChange: (settings: ReadingSettings) => void
  initialOffset: number;
  onOffset: (offset: number) => void;
  flushReadingRef: RefObject<(() => void) | null>;
  onHistory: () => void;
  onOpenFile: (event: MouseEvent<HTMLButtonElement>) => void
  notices: ReactNode
}

export function ReaderContent({
  readingDocument,
  settings,
  onSettingsChange,
  initialOffset,
  onOffset,
  flushReadingRef,
  onHistory,
  onOpenFile,
  notices,
}: ReaderContentProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  const { articleRef, headerRef, sampleRef, flushRef } = useReadingPosition(
    readingDocument,
    settings,
    initialOffset,
    onOffset,
  )

  useLayoutEffect(() => {
    flushReadingRef.current = () => flushRef.current?.();
    return () => {
      flushReadingRef.current = null;
    };
  }, [flushReadingRef, flushRef]);

  const closeSettings = useCallback(() => setSettingsOpen(false), [])

  const typography: CSSProperties = {
    fontFamily: `var(--font-${settings.font})`,
    fontSize: `${settings.fontSize / 16}rem`,
    lineHeight: settings.lineHeight,
  }

  return (
    <div className={styles.reader}>
      <header className={styles.toolbar} ref={headerRef}>
        <div className={styles.row}>
          <h1 className={styles.fileTitle} hidden={collapsed}>
            {readingDocument.displayName}
          </h1>
          <div className={styles.actions}>
            {!collapsed && (
              <>
                <button type="button" onClick={onHistory}>Lịch sử</button>
                <button type="button" onClick={onOpenFile}>Mở tệp TXT</button>
                <div className={styles.settingsAnchor}>
                  <button
                    aria-controls={settingsOpen ? "reading-settings" : undefined}
                    aria-expanded={settingsOpen}
                    ref={settingsButtonRef}
                    type="button"
                    onClick={() => setSettingsOpen((open) => !open)}
                  >
                    Cài đặt chữ
                  </button>
                  {settingsOpen && (
                    <ReadingSettingsPanel
                      settings={settings}
                      triggerRef={settingsButtonRef}
                      onClose={closeSettings}
                      onChange={(next) => {
                        sampleRef.current?.()
                        onSettingsChange(next)
                      }}
                    />
                  )}
                </div>
              </>
            )}
            <button
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Hiện thanh công cụ" : "Thu gọn thanh công cụ"}
              className={styles.toggle}
              type="button"
              onClick={(event) => {
                event.currentTarget.focus({ preventScroll: true })
                sampleRef.current?.()
                closeSettings()
                setCollapsed((value) => !value)
              }}
            >
              <span aria-hidden="true">{collapsed ? "⌄" : "⌃"}</span>
            </button>
          </div>
        </div>
        {notices}
      </header>

      <article
        aria-label={readingDocument.displayName}
        className={styles.content}
        ref={articleRef}
        style={typography}
        tabIndex={-1}
      >
        {readingDocument.text}
      </article>
    </div>
  )
}
