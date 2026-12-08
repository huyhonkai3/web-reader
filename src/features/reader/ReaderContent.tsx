import { useLayoutEffect, useRef } from "react"

import type { TextDocument } from "../import-text/read-text-file"

import styles from "./ReaderContent.module.css"

type ReaderContentProps = {
  readingDocument: TextDocument
}

export function ReaderContent({ readingDocument }: ReaderContentProps) {
  const contentRef = useRef<HTMLElement>(null)

  useLayoutEffect(() => {
    // Chuyển cuộn và focus sau khi React đã kết xuất nội dung vừa mở.
    window.scrollTo({ top: 0, left: 0, behavior: "instant" })
    contentRef.current?.focus({ preventScroll: true })
  }, [readingDocument])

  return (
    <article aria-label={readingDocument.displayName} className={styles.content} ref={contentRef} tabIndex={-1}>
      {readingDocument.text}
    </article>
  )
}
