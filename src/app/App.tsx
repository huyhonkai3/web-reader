import { useState } from "react";

import { HistoryScreen } from "../features/history/HistoryScreen";
import { ReadingDialog } from "../features/history/ReadingDialog";
import { historyError } from "../features/history/useHistory";
import { ReaderContent } from "../features/reader/ReaderContent";
import { loadSettings, saveSettings } from "../features/reading-settings/reading-settings";
import type { ReadingSettings } from "../features/reading-settings/reading-settings";
import { StoreError } from "../shared/browser-storage/reader-db";
import { useReadingFlow } from "./useReadingFlow";

import styles from "./App.module.css";

export function App() {
  const {
    fileInputRef, flushReadingRef, reading, error, notice, busy, recovery, dialog,
    history, openPicker, openFile, onFileChange, resume, openHistory, closeDialog,
    confirmDelete, retryCleanup, leaveDialog, tryAnotherFile, openSeparately, askDelete,
  } = useReadingFlow();
  const { load } = history;
  const [settings, setSettings] = useState(loadSettings);
  const [settingsSaveFailed, setSettingsSaveFailed] = useState(false);

  function saveTypography(next: ReadingSettings) {
    setSettings(next);
    setSettingsSaveFailed(!saveSettings(next));
  }

  const session = reading?.session;
  const warnings = session?.warning;
  function getStorageNotice() {
    if (!session) return "";
    if (session.lost) return "Bản lưu đã bị xóa. Bạn đang đọc trong tab này.";
    if (warnings?.phase === "bookmarks") return "Chưa lưu được dấu trang. Dấu mới chỉ có trong tab này.";
    if (warnings?.phase === "progress") return "Không thể lưu vị trí đọc. Bạn vẫn có thể đọc tiếp trong tab này.";
    if (warnings?.code === "blocked") {
      return "Chưa đọc được tiến độ cũ hoặc kho bị chặn. Bạn có thể đọc tạm trong tab này.";
    }
    if (warnings?.code === "unsupported" || warnings?.code === "upgrade-blocked") {
      return historyError(new StoreError(warnings.code));
    }
    if (warnings) return "Không lưu được bản sao. Lần sau bạn cần chọn lại tệp.";
    return session.stored ? "Đã lưu trong trình duyệt này." : "Đang lưu…";
  }

  const storageNotice = getStorageNotice();

  const notices = (
    <>
      <div className={styles.message} role="status">{(busy && !busy.row ? "Đang mở truyện…" : notice)}</div>
      <div className={styles.error} role="alert">{error}</div>
    </>
  );

  return (
    <main>
      <input accept=".txt" hidden onChange={onFileChange} ref={fileInputRef} type="file" />
      {reading && session ? (
        <ReaderContent
          key={reading.id}
          bookmarkSession={session}
          readingDocument={session.document}
          initialOffset={session.initialOffset}
          onOffset={session.sample}
          flushReadingRef={flushReadingRef}
          onHistory={openHistory}
          onOpenFile={openFile}
          onSettingsChange={saveTypography}
          settings={settings}
          savedNotice={session.stored && !warnings && !session.lost ? storageNotice : ""}
          notices={(
            <>
              {notices}
              <div className={styles.message} role="status">
                {(!session.stored || warnings || session.lost) && storageNotice}
                {warnings?.code === "quota" && " Hãy giải phóng dung lượng trình duyệt."}
                {warnings && warnings.phase !== "bookmarks" && <span> Chỉ trong tab này.</span>}
              </div>
              {warnings && <button className={styles.retry} onClick={() => void session.flush(true)} type="button">Thử lưu lại</button>}
              {session.positionInvalid && <p role="status">Vị trí đã lưu không hợp lệ. Truyện được mở từ đầu.</p>}
              {settingsSaveFailed && (
                <p role="status">Không thể lưu cài đặt chữ. Thay đổi vẫn áp dụng trong tab này.</p>
              )}
            </>
          )}
        />
      ) : (
        <HistoryScreen
          items={history.items}
          failed={history.failed}
          loading={history.loading}
          hasMore={Boolean(history.next)}
          busyId={busy?.row}
          recovery={recovery}
          cleanup={history.cleanup}
          notices={notices}
          focusTarget={history.focusTarget}
          onFocused={history.clearFocus}
          onOpen={openFile}
          onResume={(row) => void resume(row)}
          onRecover={(row, button) => openPicker(button, row)}
          onDelete={askDelete}
          onRetryCleanup={(id) => void retryCleanup(id)}
          onRetry={() => void load(undefined, true)}
          onMore={() => { if (history.next) void load(history.next); }}
        />
      )}
      {dialog?.kind === "delete" && (
        <ReadingDialog
          title={`Xóa «${dialog.recovery.row.displayName}» khỏi lịch sử?`}
          description={`Bản sao, tiến độ và ${dialog.recovery.row.bookmarkCount} dấu trang sẽ bị xóa khỏi trình duyệt. Tệp gốc trên máy vẫn còn.`}
          busy={dialog.busy}
          failed={dialog.failed}
          onCancel={closeDialog}
        >
          <button autoFocus disabled={dialog.busy} onClick={closeDialog} type="button">{dialog.failed ? "Đóng" : "Hủy"}</button>
          <button aria-disabled={dialog.busy} data-retry onClick={() => void confirmDelete()} type="button">
            {dialog.failed ? "Thử lại" : "Xóa truyện"}
          </button>
        </ReadingDialog>
      )}
      {dialog?.kind === "different" && (
        <ReadingDialog
          title="Tệp khác với bản đã lưu"
          description="Bạn muốn mở thành truyện riêng?"
          onCancel={closeDialog}
        >
          <button autoFocus onClick={closeDialog} type="button">Hủy</button>
          <button type="button" onClick={() => tryAnotherFile(dialog)}>Chọn lại tệp</button>
          <button type="button" onClick={() => openSeparately(dialog)}>Mở riêng</button>
        </ReadingDialog>
      )}
      {dialog?.kind === "leave" && (
        <ReadingDialog
          title="Rời truyện sẽ mất thay đổi chưa lưu."
          description={dialog.failed ? "Chưa lưu được thay đổi. Bạn có thể thử lại hoặc ở lại." : "Bạn muốn lưu lại trước khi rời truyện?"}
          onCancel={closeDialog}
        >
          <button autoFocus onClick={closeDialog} type="button">Ở lại</button>
          <button disabled={dialog.busy} onClick={() => void leaveDialog(true)} type="button">Thử lưu lại</button>
          <button disabled={dialog.busy} onClick={() => void leaveDialog(false)} type="button">Vẫn rời</button>
        </ReadingDialog>
      )}
    </main>
  );
}
