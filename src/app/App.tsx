import { useCallback, useRef, useState } from "react";
import type { ChangeEvent, MouseEvent } from "react";

import { readTextFile } from "../features/import-text/read-text-file";
import type {
  ImportErrorCode,
  TextDocument,
} from "../features/import-text/read-text-file";
import { ReaderContent } from "../features/reader/ReaderContent";
import { loadSettings, saveSettings } from "../features/reading-settings/reading-settings";
import type { ReadingSettings } from "../features/reading-settings/reading-settings";

import styles from "./App.module.css";

const importErrorMessages: Record<ImportErrorCode, string> = {
  INVALID_EXTENSION: "Hãy chọn tệp có đuôi .txt.",
  EMPTY_TEXT: "Tệp TXT này không có nội dung để đọc.",
  INVALID_ENCODING:
    "Tệp không đọc được dưới dạng UTF-8. Hãy lưu lại với mã hóa UTF-8 rồi thử lại.",
  READ_FAILED: "Không thể mở tệp. Hãy chọn lại tệp và thử lại.",
};

export function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const activeSelectionId = useRef(0);
  const [readingSession, setReadingSession] = useState<{
    document: TextDocument;
    selectionId: number;
  } | null>(null);
  const [settings, setSettings] = useState(loadSettings);
  const [settingsSaveFailed, setSettingsSaveFailed] = useState(false);
  const [progressSaveFailed, setProgressSaveFailed] = useState(false);

  const reportProgressSaveFailure = useCallback(() => {
    setProgressSaveFailed(true);
  }, []);

  const [importStatus, setImportStatus] = useState<
    "loading" | ImportErrorCode | null
  >(null);

  // Chỉ áp dụng kết quả của lần chọn tệp còn hiệu lực.
  async function handleFileChange(
    event: ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const input = event.currentTarget;
    const file = input.files?.[0];

    if (!file) {
      return;
    }

    // Giữ File trước khi xóa giá trị input để lần chọn cùng tệp vẫn phát change.
    input.value = "";

    const selectionId = ++activeSelectionId.current;
    setImportStatus("loading");
    const result = await readTextFile(file);

    // Tệp chọn trước có thể đọc xong sau tệp chọn gần nhất.
    if (selectionId !== activeSelectionId.current) {
      return;
    }

    if (!result.ok) {
      setImportStatus(result.code);
      return;
    }

    setReadingSession({ document: result.document, selectionId });
    setImportStatus(null);
  }

  function openFile(event: MouseEvent<HTMLButtonElement>) {
    event.currentTarget.focus();
    fileInputRef.current?.click();
  }

  function changeSettings(next: ReadingSettings) {
    setSettings(next);

    if (!saveSettings(next)) {
      setSettingsSaveFailed(true);
    }
  }

  const isLoading = importStatus === "loading";
  const errorMessage = importStatus && !isLoading
    ? importErrorMessages[importStatus]
    : "";

  const importNotices = (
    <>
      <div className={styles.message} role="status">
        {isLoading ? "Đang mở truyện…" : ""}
      </div>
      <div className={styles.error} role="alert">{errorMessage}</div>
    </>
  );

  return (
    <main>
      <input
        accept=".txt"
        hidden
        onChange={handleFileChange}
        ref={fileInputRef}
        type="file"
      />
      {readingSession ? (
        <ReaderContent
          key={readingSession.selectionId}
          readingDocument={readingSession.document}
          settings={settings}
          onOpenFile={openFile}
          onProgressSaveFailure={reportProgressSaveFailure}
          onSettingsChange={changeSettings}
          notices={(
            <>
              {importNotices}
              <div className={styles.message} role="status">
                {settingsSaveFailed
                  ? "Không thể lưu cài đặt chữ. Thay đổi vẫn áp dụng trong tab này."
                  : ""}
              </div>
              <div className={styles.message} role="status">
                {progressSaveFailed
                  ? "Không thể lưu vị trí đọc. Bạn vẫn có thể đọc tiếp trong tab này."
                  : ""}
              </div>
            </>
          )}
        />
      ) : (
        <header className={styles.openScreen}>
          <div className={styles.openContent}>
            <h1 className={styles.title}>Reader Web</h1>
            <p className={styles.description}>Mở truyện từ tệp TXT trên máy.</p>
            <button className={styles.openButton} onClick={openFile} type="button">
              Mở tệp TXT
            </button>
            {importNotices}
          </div>
        </header>
      )}
    </main>
  );
}
