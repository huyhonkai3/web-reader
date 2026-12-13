import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";

import { ReadingDialog } from "../history/ReadingDialog";
import type { ReadingSession } from "../history/reading-session";
import { isValidOffset } from "../reading-progress/reading-progress";
import { getBookmarkPreview } from "./bookmark-preview";

import styles from "./BookmarksPanel.module.css";

type Props = {
  id: string;
  open: boolean;
  panelRef: RefObject<HTMLElement | null>;
  closeRef: RefObject<HTMLButtonElement | null>;
  session: ReadingSession;
  items: ReadingSession["visibleBookmarks"];
  count: number | undefined;
  adding: boolean;
  jumping: boolean;
  newOffset: number | undefined;
  onClose: () => void;
  onAdd: () => void;
  onJump: (offset: number, number: number) => void;
  onRemoved: () => void;
};

type DeleteChoice = {
  offset: number;
  number: number;
  trigger: HTMLButtonElement;
};

const displayDate = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export function BookmarksPanel({
  id, open, panelRef, closeRef, session, items, count, adding, jumping, newOffset,
  onClose, onAdd, onJump, onRemoved,
}: Props) {
  const [choice, setChoice] = useState<DeleteChoice>();
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const alive = useRef(false);
  const focusAfterRetry = useRef(false);
  const emptyAddRef = useRef<HTMLButtonElement>(null);
  const focusAfterDelete = useRef<number | undefined>(undefined);
  const focusAfterAdd = useRef<number | undefined>(undefined);
  const text = session.document.text;
  const rows = useMemo(() => open ? items.map((item) => {
    const valid = item.version === 1 && isValidOffset(text, item.offset);
    return {
      ...item,
      valid,
      preview: valid ? getBookmarkPreview(text, item.offset) : "Vị trí này không còn hợp lệ.",
    };
  }) : [], [open, items, text]);

  function rowButton(offset: number) {
    return panelRef.current?.querySelector<HTMLButtonElement>('[data-bookmark="' + offset + '"] button:not(:disabled)');
  }

  useLayoutEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useLayoutEffect(() => {
    if (!open || choice) return;
    if (focusAfterDelete.current !== undefined) {
      const index = Math.min(focusAfterDelete.current, rows.length - 1);
      const button = rows[index] && rowButton(rows[index].offset);
      (button || emptyAddRef.current || closeRef.current)?.focus({ preventScroll: true });
      focusAfterDelete.current = undefined;
    } else if (focusAfterRetry.current && !retrying) {
      const button = rows[0] && rowButton(rows[0].offset);
      (button || closeRef.current)?.focus({ preventScroll: true });
      focusAfterRetry.current = false;
    } else if (newOffset !== undefined && focusAfterAdd.current !== newOffset) {
      const button = rowButton(newOffset);
      if (button) {
        button.scrollIntoView({ block: "nearest" });
        button.focus({ preventScroll: true });
        focusAfterAdd.current = newOffset;
      }
    } else if (newOffset === undefined) {
      focusAfterAdd.current = undefined;
    }
  }, [open, rows, choice, newOffset, retrying]);

  function cancelDelete() {
    if (!choice || deleting) return;
    const trigger = choice.trigger;
    setChoice(undefined);
    setDeleteFailed(false);
    requestAnimationFrame(() => (trigger.isConnected ? trigger : closeRef.current)?.focus({ preventScroll: true }));
  }

  async function confirmDelete() {
    if (!choice || deleting) return;
    setDeleting(true);
    setDeleteFailed(false);
    const removed = await session.removeBookmark(choice.offset);
    if (!alive.current) return;

    setDeleting(false);
    if (!removed) {
      setDeleteFailed(true);
      return;
    }

    focusAfterDelete.current = choice.number - 1;
    setChoice(undefined);
    onRemoved();
  }

  async function retrySave() {
    setRetrying(true);
    const saved = await session.flush(true);
    if (!alive.current) return;
    focusAfterRetry.current = saved;
    setRetrying(false);
  }

  return (
    <section
      aria-labelledby={id + "-title"}
      className={styles.panel}
      hidden={!open}
      inert={!open}
      id={id}
      ref={panelRef}
    >
      <div className={styles.heading}>
        <h2 id={id + "-title"}>{count === undefined ? "Dấu trang" : "Dấu trang (" + count + ")"}</h2>
        <button ref={closeRef} type="button" onClick={onClose}>Đóng dấu trang</button>
      </div>
      <p className={styles.storyName}>{session.document.displayName}</p>
      {session.bookmarkReadFailed && (
        <div className={styles.feedback}>
          <p role="alert">Chưa tải được dấu trang.</p>
          <button type="button" onClick={session.refreshBookmarks}>Thử lại</button>
        </div>
      )}
      {!session.bookmarkReadFailed && count === undefined && <p>Đang tải dấu trang…</p>}
      {rows.length === 0 && count === 0 && !session.bookmarkReadFailed && (
        <div className={styles.feedback}>
          <p>Chưa có dấu trang. Hãy đánh dấu dòng bạn đang đọc.</p>
          <button
            className={styles.primary}
            ref={emptyAddRef}
            type="button"
            disabled={session.lost || adding}
            onClick={onAdd}
          >
            Thêm dấu trang
          </button>
        </div>
      )}
      {session.hasTemporaryBookmarks && session.warning && (
        <button type="button" disabled={retrying || adding} onClick={() => void retrySave()}>
          {retrying ? "Đang lưu dấu trang…" : "Thử lưu dấu trang"}
        </button>
      )}
      {rows.length > 0 && (
        <ol className={styles.list}>
          {rows.map((bookmark, index) => {
            const number = index + 1;
            return (
              <li data-bookmark={bookmark.offset} className={styles.item} key={bookmark.offset}>
                <div className={styles.itemContent}>
                  <button
                    aria-label={"Đi tới dấu trang " + number + " – " + bookmark.preview}
                    aria-disabled={bookmark.valid && jumping ? true : undefined}
                    className={styles.go}
                    disabled={!bookmark.valid}
                    onClick={() => onJump(bookmark.offset, number)}
                    type="button"
                  >
                    <span className={styles.excerpt}>{bookmark.preview}</span>
                    {bookmark.valid && <span className={styles.goLabel}>Đi tới</span>}
                  </button>
                  <div className={styles.meta}>
                    Dấu {number}
                    {bookmark.createdAt !== null && " · " + displayDate.format(bookmark.createdAt)}
                    {bookmark.temporary && " · Chỉ trong tab này"}
                  </div>
                </div>
                <button
                  aria-label={"Xóa dấu trang " + number + " – " + bookmark.preview}
                  className={styles.remove}
                  disabled={bookmark.version !== null && bookmark.version > 1}
                  onClick={(event) => setChoice({
                    offset: bookmark.offset, number, trigger: event.currentTarget,
                  })}
                  type="button"
                >
                  Xóa
                </button>
              </li>
            );
          })}
        </ol>
      )}
      {open && choice && (
        <ReadingDialog
          title={"Xóa dấu trang " + choice.number + "?"}
          description="Vị trí đọc và các dấu khác sẽ được giữ lại."
          busy={deleting}
          failed={deleteFailed}
          onCancel={cancelDelete}
        >
          <button autoFocus type="button" disabled={deleting} onClick={cancelDelete}>
            {deleteFailed ? "Đóng" : "Hủy"}
          </button>
          <button
            aria-disabled={deleting}
            className={styles.confirmDelete}
            data-retry
            onClick={() => void confirmDelete()}
            type="button"
          >
            {deleteFailed ? "Thử lại" : "Xóa dấu trang"}
          </button>
        </ReadingDialog>
      )}
    </section>
  );
}
