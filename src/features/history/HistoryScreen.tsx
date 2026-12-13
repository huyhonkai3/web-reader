import { useLayoutEffect, useRef } from "react";
import type { MouseEvent, ReactNode } from "react";

import type { HistoryRow } from "./history-store";
import styles from "./HistoryScreen.module.css";

type Props = {
  items: HistoryRow[];
  failed: string;
  loading: boolean;
  hasMore: boolean;
  busyId: string | undefined;
  recovery: Map<string, string>;
  cleanup: string[];
  notices: ReactNode;
  focusTarget: string | undefined;
  onFocused: () => void;
  onOpen: (event: MouseEvent<HTMLButtonElement>) => void;
  onResume: (row: HistoryRow) => void;
  onRecover: (row: HistoryRow, button: HTMLButtonElement) => void;
  onDelete: (row: HistoryRow, button: HTMLButtonElement) => void;
  onRetryCleanup: (id: string) => void;
  onRetry: () => void;
  onMore: () => void;
};

const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric",
});

function sizeLabel(bytes: number): string {
  const unit = bytes >= 1048576 ? "MiB" : "KiB";
  if (bytes < 1024) return `${bytes} B`;
  const value = bytes / (unit === "MiB" ? 1048576 : 1024);
  return `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${unit}`;
}

export function HistoryScreen({
  items, failed, loading, hasMore, busyId, recovery, cleanup, notices, focusTarget,
  onFocused, onOpen, onResume, onRecover, onDelete, onRetryCleanup, onRetry, onMore,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const actionRefs = useRef(new Map<string, HTMLButtonElement>());
  const hasItems = items.length > 0;

  useLayoutEffect(() => {
    if (!focusTarget) return;
    const button = actionRefs.current.get(focusTarget);
    (focusTarget === "heading" ? headingRef.current : button ?? openRef.current)?.focus();
    onFocused();
  }, [focusTarget, onFocused]);

  return (
    <div className={hasItems ? styles.history : styles.empty}>
      <div className={styles.heading}>
        <h1 ref={headingRef} tabIndex={-1}>Reader Web</h1>
        {!hasItems && <p>Mở truyện từ tệp TXT trên máy.</p>}
        <p className={styles.privacy}>
          Reader Web lưu bản sao TXT, tiến độ và dấu trang trong trình duyệt này.
          Người dùng chung hồ sơ có thể xem. Hãy giữ tệp gốc.
        </p>
        <button className={!hasItems ? styles.primary : undefined} onClick={onOpen} ref={openRef} type="button">
          Mở tệp TXT
        </button>
      </div>
      {notices}
      {loading && <p role="status">Đang tải lịch sử…</p>}
      {failed && (
        <div className={styles.issue}>
          <p role="alert">{failed}</p>
          <button onClick={onRetry} type="button">Thử lại</button>
        </div>
      )}
      {hasItems && (
        <section aria-labelledby="recent-title">
          <h2 id="recent-title">Đọc gần đây</h2>
          <ul className={styles.list}>
            {items.map((row, index) => {
              const issue = recovery.get(row.id);
              const label = row.shortId ? `${row.displayName}, bản ${row.shortId}` : row.displayName;
              const action = issue ? "Chọn lại tệp" : "Đọc tiếp";
              return (
                <li className={styles.row} key={row.id}>
                  <div className={styles.metadata}>
                    <h3>{row.displayName}</h3>
                    <p>
                      Mở lúc {dateFormat.format(row.lastOpenedAt)} · {sizeLabel(row.byteLength)} · {row.bookmarkCount} dấu trang
                      {row.shortId && ` · Bản ${row.shortId}`}
                    </p>
                    {issue && <p className={styles.issue} role="alert">{issue}</p>}
                    {busyId === row.id && <p role="status">Đang khôi phục…</p>}
                  </div>
                  <div className={styles.actions}>
                    <button
                      aria-disabled={busyId === row.id}
                      aria-label={`${action} ${label}`}
                      className={index === 0 ? styles.primary : undefined}
                      onClick={(event) => {
                        if (busyId === row.id) return;
                        if (issue) onRecover(row, event.currentTarget);
                        else onResume(row);
                      }}
                      ref={(node) => {
                        if (node) actionRefs.current.set(row.id, node);
                        else actionRefs.current.delete(row.id);
                      }}
                      type="button"
                    >
                      {action}
                    </button>
                    <button
                      aria-label={`Xóa khỏi lịch sử ${label}`}
                      className={styles.dangerText}
                      onClick={(event) => onDelete(row, event.currentTarget)}
                      type="button"
                    >
                      Xóa khỏi lịch sử
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          {hasMore && <button disabled={loading} onClick={onMore} type="button">Xem thêm</button>}
        </section>
      )}
      {cleanup.map((id) => (
        <div className={styles.issue} key={id}>
          <p role="alert">Đã xóa bản sao và dấu trang. Chưa xóa được tiến độ cũ.</p>
          <button type="button" onClick={() => onRetryCleanup(id)}>Thử xóa lại</button>
        </div>
      ))}
    </div>
  );
}
