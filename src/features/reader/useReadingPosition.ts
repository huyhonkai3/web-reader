import { useLayoutEffect, useRef } from "react";

import type { TextDocument } from "../import-text/read-text-file";
import type { ReadingSettings } from "../reading-settings/reading-settings";
import { measureOffset, restoreOffset } from "./reading-position";
import type { ReadingViewport } from "./reading-position";

const scrollKeys = new Set([
  "ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " ",
]);

type Layout = ReadingViewport & {
  articleWidth: number;
  articleHeight: number;
  articleEnd: number;
  viewportWidth: number;
  viewportHeight: number;
};

export function useReadingPosition(
  readingDocument: TextDocument,
  settings: ReadingSettings,
  initialOffset: number,
  settingsOpen: boolean,
  toolbarExpanded: boolean,
  onOffset: (offset: number) => void,
  onFontError: (failed: boolean) => void,
  onProgress: (fraction: number) => void,
) {
  const articleRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const settingsPanelRef = useRef<HTMLElement>(null);
  const endSpacerRef = useRef<HTMLDivElement>(null);
  const sampleRef = useRef<() => void>(null);
  const reflowRef = useRef<(force: boolean, keepVisible: boolean) => void>(null);
  const flushRef = useRef<() => void>(null);
  const adjustInitialRef = useRef<(offset: number) => void>(null);
  const loadFontRef = useRef<(font: string) => void>(null);
  const initialOffsetRef = useRef(initialOffset);
  const lastTypography = useRef(settings);

  useLayoutEffect(() => {
    initialOffsetRef.current = initialOffset;
    adjustInitialRef.current?.(initialOffset);
  }, [initialOffset]);

  useLayoutEffect(() => {
    const content = articleRef.current;
    const toolbar = headerRef.current;
    const settingsPanel = settingsPanelRef.current;
    const endSpacer = endSpacerRef.current;
    const child = content?.firstChild;

    if (!content || !toolbar || !settingsPanel || !endSpacer || !(child instanceof Text)) return;

    const article = content;
    const header = toolbar;
    const panel = settingsPanel;
    const spacer = endSpacer;
    const node = child;

    let offset = initialOffsetRef.current;
    let submittedOffset = offset;
    let lastAttemptAt = -Infinity;
    let timer: number | undefined;
    let scrollFrame = 0;
    let lastScrollY = window.scrollY;
    let lastScrollInput = -Infinity;
    let scrollVersion = 0;
    let fontRequest = 0;
    let pendingFontScrollVersion: number | undefined;
    let active = true;
    let layout: Layout;

    function readLayout(): Layout {
      const articleRect = article.getBoundingClientRect();
      const bottomPadding = Number.parseFloat(getComputedStyle(article).paddingBlockEnd);
      const articleEnd = articleRect.bottom + window.scrollY - bottomPadding;
      const top = Math.max(0, header.getBoundingClientRect().bottom);
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = window.innerHeight;
      const gutter = viewportWidth < 320 ? 8 : viewportWidth < 768 ? 16 : 24;
      const placement = viewportWidth - gutter - articleRect.right >= 332 ? "side" : "bottom";
      const headerBottom = `${top}px`;
      if (header.style.getPropertyValue("--reader-header-bottom") !== headerBottom) {
        header.style.setProperty("--reader-header-bottom", headerBottom);
      }

      let bottom = viewportHeight;

      // Chừa đệm cuối cho dòng cuối khi bảng ở dưới, để cuộn được tới vùng còn thấy.
      if (!panel.hidden) {
        if (panel.dataset.placement !== placement) panel.dataset.placement = placement;
        if (placement === "bottom") bottom = Math.min(bottom, panel.getBoundingClientRect().top);
      }
      const extra = `${Math.max(0, viewportHeight - bottom)}px`;
      if (spacer.style.height !== extra) spacer.style.height = extra;

      return {
        top,
        bottom,
        articleWidth: articleRect.width,
        articleHeight: articleRect.height,
        articleEnd,
        viewportWidth,
        viewportHeight,
      };
    }

    function flush() {
      window.clearTimeout(timer);
      timer = undefined;
      if (offset === submittedOffset) return;

      lastAttemptAt = performance.now();
      submittedOffset = offset;
      onOffset(offset);
    }

    function sampleScroll(position: Layout) {
      if (window.scrollY === lastScrollY) return;
      lastScrollY = window.scrollY;
      scrollVersion += 1;
      offset = measureOffset(node, position, offset) ?? offset;

      if (timer === undefined && offset !== submittedOffset) {
        const delay = Math.max(0, 1000 - (performance.now() - lastAttemptAt));
        timer = window.setTimeout(flush, delay);
      }
    }

    function updateProgress(position: Layout) {
      // Dừng ở cuối văn bản, trước khoảng đệm của bài và bảng cài đặt.
      const distance = position.articleEnd - position.viewportHeight;
      const fraction = distance > 0 ? Math.min(1, Math.max(0, window.scrollY / distance)) : 1;
      onProgress(fraction);
    }

    function reflow(force = false, keepVisible = false) {
      const next = readLayout();
      keepReadingPosition(next, force, keepVisible);
      updateProgress(next);
    }

    function keepReadingPosition(next: Layout, force: boolean, keepVisible: boolean) {
      const viewportChanged = !layout || next.top !== layout.top ||
        next.viewportWidth !== layout.viewportWidth || next.viewportHeight !== layout.viewportHeight;
      const changed = viewportChanged || next.bottom !== layout.bottom ||
        next.articleWidth !== layout.articleWidth || next.articleHeight !== layout.articleHeight;
      layout = next;

      if (force && keepVisible && !changed) return;

      const scrolling = performance.now() - lastScrollInput < 180;
      if (!force && (scrolling || !changed)) {
        sampleScroll(next);
        return;
      }

      // Các tập con của font có thể đổi bố cục riêng khi người đọc đã cuộn.
      if (!force && !viewportChanged && pendingFontScrollVersion !== undefined &&
        pendingFontScrollVersion !== scrollVersion) {
        lastScrollY = window.scrollY;
        return;
      }

      restoreOffset(node, offset, next, keepVisible);
      lastScrollY = window.scrollY;
    }

    function onScroll() {
      if (scrollFrame || window.scrollY === lastScrollY) return;
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        reflow();
      });
    }

    function noteScrollInput(event: Event) {
      if (event instanceof WheelEvent && (event.ctrlKey || event.deltaY === 0)) return;
      if (event instanceof KeyboardEvent &&
        (!scrollKeys.has(event.key) || event.defaultPrevented || event.ctrlKey ||
          event.metaKey || (event.target !== article && event.target !== document.body))) return;
      // Cuộn bảng chữ hoặc bảng công cụ không phải cuộn văn bản.
      if (event.target instanceof Node && header.contains(event.target)) return;
      lastScrollInput = performance.now();
    }

    function onPageHide() {
      reflow();
      flush();
    }

    function flushWhenHidden() {
      if (document.visibilityState === "hidden") onPageHide();
    }

    function loadFont(font: string) {
      const family = font === "sans" ? "Noto Sans" : "Noto Serif";
      const request = ++fontRequest;
      const version = scrollVersion;
      onFontError(false);
      const unavailable = Array.from(document.fonts).filter((face) =>
        face.family.replace(/['"]/g, "") === family && face.weight === "400" &&
        face.status !== "loaded",
      );
      pendingFontScrollVersion = unavailable.length ? version : undefined;
      if (!unavailable.length) return;

      // Chờ cả Latin và tiếng Việt, kể cả khi trình duyệt đã dùng được một tập con.
      const loaded = Promise.all(unavailable.map((face) => face.load()));
      void loaded.then(() => document.fonts.ready).then(() => {
        if (!active || request !== fontRequest) return;
        // Kiểm tra cuộn đã xảy ra nhưng callback của khung hình chưa chạy.
        if (window.scrollY !== lastScrollY && performance.now() - lastScrollInput < 180) {
          sampleScroll(readLayout());
        }
        if (version === scrollVersion) {
          reflow(true, false);
        } else {
          // Observer có thể chạy sau Promise. Ghi nhận bố cục vừa tải trước khi bỏ cờ.
          layout = readLayout();
          lastScrollY = window.scrollY;
          updateProgress(layout);
        }
        pendingFontScrollVersion = undefined;
      }, () => {
        if (!active || request !== fontRequest) return;
        pendingFontScrollVersion = undefined;
        onFontError(true);
      });
    }

    const observer = new ResizeObserver(() => reflow());
    const sample = () => reflow();
    sampleRef.current = sample;
    reflowRef.current = reflow;
    flushRef.current = onPageHide;
    loadFontRef.current = loadFont;
    adjustInitialRef.current = (next) => {
      offset = next;
      submittedOffset = next;
      reflow(true);
    };

    reflow(true);
    article.focus({ preventScroll: true });
    observer.observe(article);
    observer.observe(header);
    observer.observe(panel);
    window.addEventListener("resize", sample);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("wheel", noteScrollInput, { passive: true });
    window.addEventListener("touchmove", noteScrollInput, { passive: true });
    window.addEventListener("keydown", noteScrollInput);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", flushWhenHidden);

    return () => {
      active = false;
      if (article.isConnected && window.scrollY !== lastScrollY) sampleScroll(layout);
      flush();
      cancelAnimationFrame(scrollFrame);
      observer.disconnect();
      window.removeEventListener("resize", sample);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("wheel", noteScrollInput);
      window.removeEventListener("touchmove", noteScrollInput);
      window.removeEventListener("keydown", noteScrollInput);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", flushWhenHidden);
      sampleRef.current = null;
      reflowRef.current = null;
      flushRef.current = null;
      loadFontRef.current = null;
      adjustInitialRef.current = null;
    };
  }, [readingDocument, onOffset, onFontError, onProgress]);

  useLayoutEffect(() => {
    const previous = lastTypography.current;
    lastTypography.current = settings;
    if (previous.font !== settings.font || previous.fontSize !== settings.fontSize ||
      previous.lineHeight !== settings.lineHeight) reflowRef.current?.(true, false);
  }, [settings]);

  useLayoutEffect(() => {
    reflowRef.current?.(true, true);
  }, [settingsOpen, toolbarExpanded]);

  useLayoutEffect(() => {
    loadFontRef.current?.(settings.font);
  }, [readingDocument, settings.font]);

  return { articleRef, headerRef, settingsPanelRef, endSpacerRef, sampleRef, flushRef };
}
