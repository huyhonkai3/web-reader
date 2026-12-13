import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, MouseEvent, ReactNode, RefObject } from "react";

import { BookmarksPanel } from "../bookmarks/BookmarksPanel";
import type { ReadingSession } from "../history/reading-session";
import type { TextDocument } from "../import-text/read-text-file";
import { ReadingSettingsPanel } from "../reading-settings/ReadingSettingsPanel";
import type { ReadingSettings } from "../reading-settings/reading-settings";
import { useReadingPosition } from "./useReadingPosition";

import styles from "./ReaderContent.module.css";

type ReaderContentProps = {
  bookmarkSession: ReadingSession;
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

type ToolbarView = "compact" | "tools" | "settings" | "bookmarks";
type FocusTarget = "history" | "toggle" | "settings" | "font" | "bookmarkButton" | "bookmarkClose" | "article";

const narrowToolbar = "(width < 960px)";

export function ReaderContent({
  bookmarkSession,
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
  const [bookmarkNotice, setBookmarkNotice] = useState("");
  const [bookmarkError, setBookmarkError] = useState("");
  const [newOffset, setNewOffset] = useState<number>();
  const [adding, setAdding] = useState(false);
  const [jumping, setJumping] = useState(false);
  const jumpFrame = useRef(0);
  const [savedBookmark, setSavedBookmark] = useState(false);
  const viewRef = useRef(view);
  const addingRef = useRef(false);
  const alive = useRef(false);
  const panelView = view === "settings" || view === "bookmarks" ? view : undefined;
  const settingsOpen = panelView === "settings";
  const bookmarksOpen = panelView === "bookmarks";
  const bookmarksButtonRef = useRef<HTMLButtonElement>(null);
  const bookmarksCloseRef = useRef<HTMLButtonElement>(null);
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
    articleRef, headerRef, settingsPanelRef, bookmarksPanelRef, endSpacerRef, sampleRef, flushRef,
    measureBookmarkRef, clearBookmarkRef, jumpRef,
  } = useReadingPosition(
    readingDocument, settings, initialOffset, panelView, view !== "compact",
    onOffset, setFontFailed, updateProgress,
  );

  const { key, bookmarkRevision, lost } = bookmarkSession;
  const bookmarks = bookmarkSession.visibleBookmarks;
  const bookmarkCount = !bookmarkSession.bookmarkReadFailed &&
    (bookmarkSession.bookmarks !== undefined || lost || (!key && bookmarkSession.warning))
    ? bookmarks.length
    : undefined;

  useEffect(() => {
    if (!key || lost) return;
    const request = new AbortController();
    void bookmarkSession.loadBookmarks(request.signal);
    return () => request.abort();
  }, [bookmarkSession, key, bookmarkRevision, lost]);

  useEffect(() => {
    if (!bookmarkNotice) return;
    const timer = window.setTimeout(() => setBookmarkNotice(""), 3000);
    return () => window.clearTimeout(timer);
  }, [bookmarkNotice]);

  useEffect(() => {
    if (!savedBookmark) return;
    const timer = window.setTimeout(() => setSavedBookmark(false), 180);
    return () => window.clearTimeout(timer);
  }, [savedBookmark]);

  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      cancelAnimationFrame(jumpFrame.current);
      jumpFrame.current = 0;
    };
  }, []);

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
      bookmarkButton: bookmarksButtonRef.current,
      bookmarkClose: bookmarksCloseRef.current,
      article: articleRef.current,
    };
    viewRef.current = view;
    if (view !== "bookmarks") {
      setNewOffset(undefined);
      cancelAnimationFrame(jumpFrame.current);
      jumpFrame.current = 0;
      setJumping(false);
    }
    if (view === "compact" || (view === "tools" && !window.matchMedia(narrowToolbar).matches)) {
      clearBookmarkRef.current?.();
    }
    if (pendingFocus.current) targets[pendingFocus.current]?.focus({ preventScroll: true });
    pendingFocus.current = undefined;
  }, [view]);

  useEffect(() => {
    if (view === "compact") return;
    const panel = bookmarksOpen ? bookmarksPanelRef : settingsPanelRef;

    function isPanelTrigger(target: Node) {
      return Boolean(settingsButtonRef.current?.contains(target) || bookmarksButtonRef.current?.contains(target));
    }

    function onFocus(event: FocusEvent) {
      const target = event.target;
      if (!(target instanceof HTMLElement) || target === document.body ||
        (target === toggleRef.current && !target.matches(":focus-visible"))) return;

      if (panelView && !panel.current?.contains(target) && !isPanelTrigger(target)) {
        setView(window.matchMedia(narrowToolbar).matches ? "compact" : "tools");
      }
    }

    function onOutsideClick(event: globalThis.MouseEvent) {
      const target = event.target;
      const narrow = window.matchMedia(narrowToolbar).matches;
      if (!(target instanceof Node) || target === toggleRef.current ||
        toggleRef.current?.contains(target)) return;
      if (panelView) {
        // Nút thêm từ danh sách trống có thể rời DOM trước khi click nổi tới document.
        if ((panel.current && event.composedPath().includes(panel.current)) || isPanelTrigger(target)) return;

        // Giữ focus ở đích bấm nếu trình duyệt đã chuyển focus tới đó.
        const focus = document.activeElement;
        if (focus === document.body || panel.current?.contains(focus)) {
          pendingFocus.current = narrow ? "toggle" : bookmarksOpen ? "bookmarkButton" : "settings";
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
  }, [view, panelView, bookmarksOpen, actionsRef, headerRef, settingsPanelRef, bookmarksPanelRef]);

  function show(next: ToolbarView, focus: FocusTarget) {
    sampleRef.current?.();
    if (next === "bookmarks" ||
      (next === "tools" && view === "compact" && window.matchMedia(narrowToolbar).matches)) {
      measureBookmarkRef.current?.(true);
    }
    pendingFocus.current = focus;
    setView(next);
  }

  function closeSettings() {
    show("tools", "settings");
  }

  function closeBookmarks() {
    setBookmarkError("");
    show("tools", "bookmarkButton");
  }

  async function addBookmark(fromPanel = false) {
    if (addingRef.current || lost) return;
    setBookmarkError("");
    const offset = measureBookmarkRef.current?.();
    if (offset == null) {
      setBookmarkError("Chưa xác định được dòng đang đọc. Hãy cuộn nhẹ rồi thử lại.");
      return;
    }

    addingRef.current = true;
    setAdding(true);
    setBookmarkNotice("");
    if (!fromPanel && window.matchMedia(narrowToolbar).matches) show("compact", "toggle");
    const result = await bookmarkSession.addBookmark(offset);
    if (!alive.current) return;
    addingRef.current = false;
    setAdding(false);

    if (result === "gone") {
      setBookmarkError("Bản lưu đã bị xóa. Chưa thể thêm dấu trang.");
      return;
    }
    if (fromPanel && viewRef.current === "bookmarks") setNewOffset(offset);
    if (result === "saved") {
      setSavedBookmark(true);
      setBookmarkNotice("Đã thêm dấu trang.");
    } else if (result === "duplicate") {
      setBookmarkNotice("Dòng này đã được đánh dấu.");
    }
  }

  function jumpToBookmark(offset: number, number: number) {
    if (jumpFrame.current || lost) return;
    setBookmarkError("");
    setJumping(true);

    // Cho trạng thái chờ lên một khung trước khi đo Range trên tệp lớn.
    jumpFrame.current = requestAnimationFrame(() => {
      jumpFrame.current = requestAnimationFrame(() => {
        jumpFrame.current = 0;
        setJumping(false);
        if (bookmarkSession.lost || !jumpRef.current?.(offset)) {
          setBookmarkError("Chưa thể đi tới dấu trang. Hãy thử lại.");
          return;
        }
        pendingFocus.current = "article";
        setView(window.matchMedia(narrowToolbar).matches ? "compact" : "tools");
        setBookmarkNotice("Đã tới dấu trang " + number + ".");
      });
    });
  }

  function onToolbarKeyDown(event: KeyboardEvent<HTMLElement>) {
    // Danh sách native của select xử lý Esc trước khi sự kiện tới trình đọc.
    if (event.key !== "Escape" || event.defaultPrevented || view === "compact" ||
      (event.target instanceof Element && event.target.closest("dialog[open]"))) return;
    event.preventDefault();
    event.stopPropagation();
    if (settingsOpen) closeSettings();
    else if (bookmarksOpen) closeBookmarks();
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
              aria-disabled={adding || lost}
              className={styles.addBookmark}
              data-added={savedBookmark || undefined}
              onClick={() => void addBookmark()}
              type="button"
            >
              Thêm dấu trang
            </button>
            <button
              aria-controls={id + "-bookmarks"}
              aria-expanded={bookmarksOpen}
              onClick={() => bookmarksOpen ? closeBookmarks() : show("bookmarks", "bookmarkClose")}
              ref={bookmarksButtonRef}
              type="button"
            >
              {bookmarkCount === undefined ? "Dấu trang" : "Dấu trang (" + bookmarkCount + ")"}
            </button>
            <BookmarksPanel
              adding={adding}
              closeRef={bookmarksCloseRef}
              count={bookmarkCount}
              id={id + "-bookmarks"}
              items={bookmarks}
              jumping={jumping}
              newOffset={newOffset}
              onAdd={() => void addBookmark(true)}
              onClose={closeBookmarks}
              onJump={jumpToBookmark}
              onRemoved={() => {
                setNewOffset(undefined);
                setBookmarkError("");
                setBookmarkNotice("Đã xóa dấu trang.");
              }}
              open={bookmarksOpen}
              panelRef={bookmarksPanelRef}
              session={bookmarkSession}
            />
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
          <div className={styles.bookmarkNotice} role="status">
            {jumping ? "Đang đi tới dấu trang…" : adding ? "Đang lưu dấu trang…" : bookmarkNotice}
          </div>
          {bookmarkError && <div className={styles.bookmarkError} role="alert">{bookmarkError}</div>}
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
          const target = view === "compact" || (panelView && window.matchMedia(narrowToolbar).matches)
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
