import { useLayoutEffect, useRef } from "react"

import type { TextDocument } from "../import-text/read-text-file"
import { loadProgress, saveProgress } from "../reading-progress/reading-progress"
import type { ReadingSettings } from "../reading-settings/reading-settings"
import { measureOffset, restoreOffset } from "./reading-position"

export function useReadingPosition(
  readingDocument: TextDocument,
  settings: ReadingSettings,
  reportSaveFailure: () => void,
) {
  const articleRef = useRef<HTMLElement>(null)
  const headerRef = useRef<HTMLElement>(null)
  const sampleRef = useRef<() => void>(null)
  const restoreRef = useRef<() => void>(null)

  useLayoutEffect(() => {
    const content = articleRef.current
    const toolbar = headerRef.current
    const child = content?.firstChild

    if (!content || !toolbar || !(child instanceof Text)) {
      return
    }

    const article = content
    const header = toolbar
    const node = child
    const { id } = readingDocument
    let offset = loadProgress(readingDocument)
    let savedOffset = offset
    let lastAttemptAt = -Infinity
    let timer: number | undefined
    let lastScrollY = window.scrollY
    let layout = ""

    function getLayout() {
      return `${article.offsetWidth}:${article.offsetHeight}:${header.offsetHeight}`
    }

    function restore() {
      layout = getLayout()
      restoreOffset(node, offset, header.offsetHeight + 4)

      // Ghi nhận tọa độ sau khi trình duyệt đã giới hạn cuộn ở cuối trang.
      lastScrollY = window.scrollY
    }

    function sample(restoreAfterResize = true) {
      if (getLayout() !== layout) {
        if (restoreAfterResize) {
          restore()
        }
        return
      }

      if (window.scrollY === lastScrollY) {
        return
      }

      lastScrollY = window.scrollY
      offset = measureOffset(node, header.getBoundingClientRect().bottom + 2) ?? offset
    }

    function cancelTimer() {
      window.clearTimeout(timer)
      timer = undefined
    }

    function flush() {
      cancelTimer()

      if (offset === savedOffset) {
        return
      }

      lastAttemptAt = performance.now()

      // Khóa phiên đọc giữ id của tệp đã đo, kể cả khi App đang đổi truyện.
      if (saveProgress(id, offset)) {
        savedOffset = offset
      } else {
        reportSaveFailure()
      }
    }

    function onScroll() {
      sample()

      if (timer === undefined && offset !== savedOffset) {
        const delay = Math.max(0, 1000 - (performance.now() - lastAttemptAt))
        timer = window.setTimeout(flush, delay)
      }
    }

    function flushWhenHidden() {
      if (document.visibilityState === "hidden") {
        onPageHide()
      }
    }

    function onPageHide() {
      sample()
      flush()
    }

    const observer = new ResizeObserver(() => {
      if (getLayout() !== layout) {
        restore()
      }
    })

    sampleRef.current = sample
    restoreRef.current = restore
    restore()
    article.focus({ preventScroll: true })
    observer.observe(article)
    observer.observe(header)
    window.addEventListener("scroll", onScroll, { passive: true });

    // Ghi tiến độ còn chờ khi người dùng rời trang.
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", flushWhenHidden);
    document.fonts.addEventListener("loadingdone", restore);

    return () => {
      // Flush trước khi phiên mới nạp offset, kể cả khi mở lại chính tệp này.
      if (article.isConnected) {
        sample(false)
      }
      flush()
      observer.disconnect()
      window.removeEventListener("scroll", onScroll)
      window.removeEventListener("pagehide", onPageHide)
      document.removeEventListener("visibilitychange", flushWhenHidden)
      document.fonts.removeEventListener("loadingdone", restore)
      sampleRef.current = null
      restoreRef.current = null
    }
  }, [readingDocument, reportSaveFailure])

  // Khôi phục sau đổi chữ ngay cả khi chiều cao và chiều rộng không đổi.
  useLayoutEffect(() => {
    restoreRef.current?.()
  }, [settings.font, settings.fontSize, settings.lineHeight])

  return { articleRef, headerRef, sampleRef }
}
