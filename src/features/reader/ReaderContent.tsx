import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode, RefObject } from "react";

import type { TextDocument } from "../import-text/read-text-file";
import { ReadingSettingsPanel } from "../reading-settings/ReadingSettingsPanel";
import type { ReadingSettings } from "../reading-settings/reading-settings";
import { useReadingPosition } from "./useReadingPosition";

import styles from "./ReaderContent.module.css";

type ReaderContentProps = {
  readingDocument: TextDocument;
  settings: ReadingSettings;
  onSettingsChange: (settings: ReadingSettings) => void;
  initialOffset: number;
  onOffset: (offset: number) => void;
  flushReadingRef: RefObject<(() => void) | null>;
  onHistory: () => void;
  onOpenFile: (event: MouseEvent<HTMLButtonElement>) => void;
  notices: ReactNode;
  savedNotice: string;
};

type ToolbarView = "compact" | "tools" | "settings";
type FocusTarget = "history" | "toggle" | "settings" | "font";

const narrowToolbar = "(width < 960px)";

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
  savedNotice,
}: ReaderContentProps) {
  const id = useId();
  const [view, setView] = useState<ToolbarView>("compact");
  const [fontFailed, setFontFailed] = useState(false);
  const settingsOpen = view === "settings";
  const historyButtonRef = useRef<HTMLButtonElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const fontRef = useRef<HTMLSelectElement>(null);
  const actionsRef = useRef<HTMLElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const progressLabelRef = useRef<HTMLSpanElement>(null);
  const pendingFocus = useRef<FocusTarget | undefined>(undefined);
  const updateProgress = useCallback((fraction: number) => {
    const meter = progressRef.current;
    const label = progressLabelRef.current;
    if (!meter || !label) return;

    // Cập nhật vạch trên cùng khung cuộn mà không kết xuất lại văn bản truyện.
    meter.style.setProperty("--reading-progress", String(fraction));
    const percent = String(Math.floor(fraction * 100));
    if (meter.getAttribute("aria-valuenow") !== percent) {
      meter.setAttribute("aria-valuenow", percent);
      label.textContent = percent + "%";
    }
  }, []);

  const {
    articleRef, headerRef, settingsPanelRef, endSpacerRef, sampleRef, flushRef,
  } = useReadingPosition(
    readingDocument, settings, initialOffset, settingsOpen, view !== "compact",
    onOffset, setFontFailed, updateProgress,
  );

  useLayoutEffect(() => {
    flushReadingRef.current = () => flushRef.current?.();
    return () => {
      flushReadingRef.current = null;
    };
  }, [flushReadingRef, flushRef]);

  useLayoutEffect(() => {
    const targets = {
      history: historyButtonRef.current,
      toggle: toggleRef.current,
      settings: settingsButtonRef.current,
      font: fontRef.current,
    };
    if (pendingFocus.current) targets[pendingFocus.current]?.focus({ preventScroll: true });
    pendingFocus.current = undefined;
  }, [view]);

  useEffect(() => {
    if (view === "compact") return;

    function onFocus(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof HTMLElement) ||
        (target === toggleRef.current && !target.matches(":focus-visible"))) return;

      if (settingsOpen && !settingsPanelRef.current?.contains(target) &&
        target !== settingsButtonRef.current) {
        setView(window.matchMedia(narrowToolbar).matches ? "compact" : "tools");
      }
    }

    function onOutsideClick(event: globalThis.MouseEvent) {
      const target = event.target;
      const narrow = window.matchMedia(narrowToolbar).matches;
      if (!(target instanceof Node) || target === toggleRef.current ||
        toggleRef.current?.contains(target)) return;
      if (settingsOpen) {
        if (settingsPanelRef.current?.contains(target) || settingsButtonRef.current?.contains(target)) return;

        // Giữ focus ở đích bấm nếu trình duyệt đã chuyển focus tới đó.
        const focus = document.activeElement;
        if (focus === document.body || settingsPanelRef.current?.contains(focus)) {
          pendingFocus.current = narrow ? "toggle" : "settings";
        }
        setView(narrow ? "compact" : "tools");
      } else if (narrow && !headerRef.current?.contains(target)) {
        if (actionsRef.current?.contains(document.activeElement)) pendingFocus.current = "toggle";
        setView("compact");
      }
    }

    document.addEventListener("focusin", onFocus);
    document.addEventListener("click", onOutsideClick);
    return () => {
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("click", onOutsideClick);
    };
  }, [view, settingsOpen, actionsRef, headerRef, settingsPanelRef]);

  function show(next: ToolbarView, focus: FocusTarget) {
    sampleRef.current?.();
    pendingFocus.current = focus;
    setView(next);
  }

  function closeSettings() {
    show("tools", "settings");
  }

  function onToolbarKeyDown(event: KeyboardEvent<HTMLElement>) {
    // Danh sách native của select xử lý Esc trước khi sự kiện tới trình đọc.
    if (event.key !== "Escape" || event.defaultPrevented || view === "compact") return;
    event.preventDefault();
    event.stopPropagation();
    if (settingsOpen) closeSettings();
    else show("compact", "toggle");
  }

  const typography: CSSProperties = {
    fontFamily: `var(--font-${settings.font})`,
    fontSize: `${settings.fontSize / 16}rem`,
    lineHeight: settings.lineHeight,
  };
  const toggleLabel = view === "compact" ? "Hiện thanh công cụ" : "Thu gọn thanh công cụ";

  return (
    <div className={styles.reader}>
      <header className={styles.toolbar} data-view={view} onKeyDown={onToolbarKeyDown} ref={headerRef}>
        <button
          className={styles.skip}
          type="button"
          onClick={() => articleRef.current?.focus({ preventScroll: true })}
        >
          Đến nội dung
        </button>
        <div className={styles.row}>
          <div className={styles.identity}>
            <h1 className={styles.fileTitle} title={readingDocument.displayName}>
              {readingDocument.displayName}
            </h1>
            {savedNotice && <div className={styles.savedNotice}>{savedNotice}</div>}
          </div>
          <div
            aria-label="Tiến độ đọc"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
            className={styles.progress}
            ref={progressRef}
            role="progressbar"
          >
            <span aria-hidden="true" className={styles.progressCaption}>Đã đọc</span>
            <span aria-hidden="true" className={styles.progressValue} ref={progressLabelRef}>0%</span>
            <span aria-hidden="true" className={styles.progressTrack} />
          </div>
          <nav
            aria-label="Thanh công cụ đọc"
            className={styles.actions}
            inert={view === "compact"}
            id={`${id}-tools`}
            ref={actionsRef}
          >
            <button type="button" onClick={onHistory} ref={historyButtonRef}>Lịch sử</button>
            <button className={styles.openFile} type="button" onClick={onOpenFile}>Mở tệp TXT</button>
            <button
              aria-controls={`${id}-settings`}
              aria-expanded={settingsOpen}
              ref={settingsButtonRef}
              type="button"
              onClick={() => settingsOpen ? closeSettings() : show("settings", "font")}
            >
              Cài đặt chữ
            </button>
            <ReadingSettingsPanel
              fontRef={fontRef}
              id={`${id}-settings`}
              open={settingsOpen}
              panelRef={settingsPanelRef}
              settings={settings}
              onClose={closeSettings}
              onChange={(next) => {
                sampleRef.current?.();
                onSettingsChange(next);
              }}
            />
          </nav>
          <button
            aria-controls={`${id}-tools`}
            aria-expanded={view !== "compact"}
            aria-label={toggleLabel}
            className={styles.toggle}
            ref={toggleRef}
            type="button"
            onClick={() => view === "compact" ? show("tools", "history") : show("compact", "toggle")}
          >
            <span aria-hidden="true" className={styles.chevron} />
            <span aria-hidden="true" className={styles.tooltip}>{toggleLabel}</span>
          </button>
        </div>
        <div className={styles.notices}>
          {notices}
          {fontFailed && (
            <div className={styles.fontWarning} role="status">
              Chưa tải được font. Đang dùng font thay thế.
            </div>
          )}
        </div>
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
      <div aria-hidden="true" ref={endSpacerRef} />
      <button
        className={styles.skip}
        type="button"
        onClick={() => {
          const target = view === "compact" || (settingsOpen && window.matchMedia(narrowToolbar).matches)
            ? toggleRef.current
            : historyButtonRef.current;
          target?.focus({ preventScroll: true });
        }}
      >
        Đến thanh công cụ
      </button>
    </div>
  );
}
