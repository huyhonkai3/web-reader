import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, MouseEvent } from "react";

import { readTextFile, readTextSource } from "../features/import-text/read-text-file";
import type { ImportErrorCode, TextDocument } from "../features/import-text/read-text-file";
import { cleanLegacy, deleteStory, initialPosition, isStoryId, readStoryData, validateGeneration } from "../features/history/history-store";
import type { HistoryRow, StoryKey } from "../features/history/history-store";
import { ReadingSession } from "../features/history/reading-session";
import type { PreparedReading } from "../features/history/reading-session";
import { historyError, useHistory } from "../features/history/useHistory";
import { getStoreError, StoreError } from "../shared/browser-storage/reader-db";

const importErrorMessages: Record<ImportErrorCode, string> = {
  INVALID_EXTENSION: "Hãy chọn tệp có đuôi .txt.",
  EMPTY_TEXT: "Tệp TXT này không có nội dung để đọc.",
  INVALID_ENCODING: "Tệp không đọc được dưới dạng UTF-8. Hãy lưu lại với mã hóa UTF-8 rồi thử lại.",
  READ_FAILED: "Không thể mở tệp. Hãy chọn lại tệp và thử lại.",
};
const missingCopy = "Không tìm thấy bản sao phù hợp. Hãy chọn lại tệp TXT ban đầu.";

type Selection = { id: number; controller: AbortController; target?: string };
type Recovery = { row: HistoryRow; button: HTMLButtonElement };
type Dialog =
  | { kind: "delete"; recovery: Recovery; busy: boolean; failed: boolean }
  | { kind: "different"; recovery: Recovery; source: Blob; document: TextDocument; selection: Selection }
  | { kind: "leave"; session: ReadingSession; selection: Selection; proceed: () => Promise<void>; busy: boolean; failed: boolean };

export function useReadingFlow() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const flushReadingRef = useRef<(() => void) | null>(null);
  const activeSelection = useRef<Selection | undefined>(undefined);
  const selectionNumber = useRef(0);
  const readingRef = useRef<ReadingSession | null>(null);
  const pickRecovery = useRef<Recovery | undefined>(undefined);
  const channel = useRef<BroadcastChannel | undefined>(undefined);
  const [reading, setReading] = useState<{ session: ReadingSession; id: number } | null>(null);
  const [, renderSession] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<{ row?: string }>();
  const [recovery, setRecovery] = useState(new Map<string, string>());
  const [dialog, setDialog] = useState<Dialog>();
  const history = useHistory(!reading);
  const { load, focus } = history;

  const validateActive = useCallback(async () => {
    const current = readingRef.current;
    if (current?.key && !current.lost) {
      try {
        await validateGeneration(current.key);
      } catch (error) {
        if (getStoreError(error) === "gone") current.lose();
      }
    }
  }, []);

  useEffect(() => {
    try {
      if (typeof BroadcastChannel === "function") channel.current = new BroadcastChannel("reader-web:history");
    } catch {
      // Vẫn đối chiếu generation trong giao dịch và khi tab hoạt động lại.
    }

    function onMessage(event: MessageEvent<unknown>) {
      if (!event.data || typeof event.data !== "object") return;
      const message = event.data as { kind?: unknown; id?: unknown; generation?: unknown };
      if (message.kind === "deleted" && isStoryId(message.id) && typeof message.generation === "string") {
        const session = readingRef.current;
        if (session?.key?.id === message.id && session.key.generation === message.generation) {
          session.lose();
        }

        const selection = activeSelection.current;
        if (selection?.target === message.id && !selection.controller.signal.aborted) {
          selection.controller.abort();
          setBusy(undefined);
          setError("Bản lưu đã bị xóa ở tab khác.");
          setDialog((current) => current?.kind === "different" || current?.kind === "leave" ? undefined : current);
        }
      }
      if (message.kind === "bookmarks" && isStoryId(message.id) && typeof message.generation === "string") {
        const session = readingRef.current;
        if (session?.key?.id === message.id && session.key.generation === message.generation) {
          session.refreshBookmarks();
        }
      }
      if (!readingRef.current) void load();
    }

    function refresh() {
      if (document.visibilityState !== "visible") return;
      const session = readingRef.current;
      if (session?.key && !session.lost) session.refreshBookmarks();
      if (!session) void load(undefined, true);
      void validateActive();
    }

    const bus = channel.current;
    bus?.addEventListener("message", onMessage);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      bus?.close();
      channel.current = undefined;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load, validateActive]);

  useEffect(() => {
    if (!reading) return;
    let first = 0;
    let second = 0;
    const session = reading.session;

    function cancelScheduledSave() {
      window.clearTimeout(fallback);
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    }

    function persist() {
      cancelScheduledSave();
      void session.flush();
    }

    // DOM và neo đã sẵn sàng. Timer cho phép ghi khi trình duyệt ngừng cấp callback khung hình.
    const fallback = window.setTimeout(persist, 160);
    first = requestAnimationFrame(() => {
      second = requestAnimationFrame(persist);
    });
    return cancelScheduledSave;
  }, [reading]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function begin(row?: string): Selection {
    activeSelection.current?.controller.abort();
    const selection = { id: ++selectionNumber.current, controller: new AbortController(), target: row };
    activeSelection.current = selection;
    setBusy({ row });
    setError("");
    setNotice("");
    return selection;
  }

  function isActive(selection: Selection) {
    return activeSelection.current === selection && !selection.controller.signal.aborted;
  }

  function complete(selection: Selection) {
    if (isActive(selection)) {
      activeSelection.current = undefined;
      setBusy(undefined);
    }
  }

  function openPicker(button: HTMLButtonElement, target?: HistoryRow) {
    button.focus();
    pickRecovery.current = target ? { row: target, button } : undefined;
    fileInputRef.current?.click();
  }

  function openFile(event: MouseEvent<HTMLButtonElement>) {
    openPicker(event.currentTarget);
  }

  function showRecovery(row: HistoryRow) {
    setRecovery((current) => new Map(current).set(row.id, missingCopy));
    focus(row.id);
  }

  function clearRecovery(id: string) {
    setRecovery((current) => {
      if (!current.has(id)) return current;
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  }

  async function leaveCurrent(selection: Selection, proceed: () => Promise<void>) {
    const session = readingRef.current;
    flushReadingRef.current?.();
    const saved = !session || await session.flush();
    if (!isActive(selection)) return;

    if (!saved && session && !session.lost) {
      setDialog({ kind: "leave", session, selection, proceed, busy: false, failed: false });
      return;
    }
    await proceed();
  }

  async function activate(selection: Selection, prepared: PreparedReading) {
    if (!isActive(selection)) return;

    if (prepared.expected) {
      try {
        await validateGeneration(prepared.expected, selection.controller.signal);
      } catch (error) {
        if (!isActive(selection)) return;
        if (!prepared.source || getStoreError(error) === "gone") throw error;
      }
    }
    if (!isActive(selection)) return;

    const storyId = prepared.document.id;
    const session = new ReadingSession(
      prepared,
      () => { if (readingRef.current === session) renderSession((version) => version + 1); },
      () => {
        clearRecovery(storyId);
        channel.current?.postMessage({ kind: "changed" });
      },
      (key) => channel.current?.postMessage({ kind: "bookmarks", ...key }),
    );

    readingRef.current = session;
    setReading({ session, id: selection.id });
    complete(selection);
  }

  async function prepareImport(selection: Selection, blob: Blob, candidate: TextDocument, expected?: StoryKey) {
    selection.target = candidate.id;
    const signal = selection.controller.signal;

    async function readCandidate() {
      try {
        return await readStoryData(candidate.id, signal);
      } catch {
        // Đã có byte hợp lệ, thử đọc tạm nếu kho không truy cập được.
        return undefined;
      }
    }

    const data = await readCandidate();
    if (!isActive(selection)) return;
    const key = data?.story ?? expected;
    if (expected && data && data.story?.generation !== expected.generation) {
      setError("Bản lưu đã bị xóa. Hãy mở tệp TXT để nhập lại.");
      complete(selection);
      return;
    }

    let reuseSource = false;
    if (data?.source) {
      const stored = await readTextSource(data.source.blob, candidate.displayName);
      if (!isActive(selection)) return;
      reuseSource = stored.ok && stored.document.id === candidate.id;
    }

    await leaveCurrent(selection, async () => {
      try {
        // Mở lại cùng tệp phải đọc tiến độ sau lượt ghi cuối của phiên đang hiển thị.
        const latest = readingRef.current?.document.id === candidate.id ? await readCandidate() : data;
        if (!isActive(selection)) return;
        const position = initialPosition(candidate, latest);
        await activate(selection, {
          document: candidate, source: blob, reuseSource, byteLength: blob.size,
          expected: key ?? latest?.story ?? undefined, createIfMissing: !key && !latest?.story,
          initialOffset: position.kind === "position" ? position.offset : 0,
          positionInvalid: position.kind === "invalid",
        });
      } catch (error) {
        if (isActive(selection)) {
          setError(getStoreError(error) === "gone" ? "Bản lưu đã bị xóa. Hãy mở tệp TXT để nhập lại." : historyError(error));
          complete(selection);
        }
      }
    });
  }

  // Chỉ áp dụng kết quả của lựa chọn mới nhất. Hủy bộ chọn không sinh lựa chọn.
  async function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    const target = pickRecovery.current;
    pickRecovery.current = undefined;
    if (!file) return;
    input.value = "";

    const selection = begin(target?.row.id);
    const result = await readTextFile(file);
    if (!isActive(selection)) return;

    if (!result.ok) {
      setError(importErrorMessages[result.code]);
      complete(selection);
      return;
    }

    if (target && target.row.id !== result.document.id) {
      setBusy(undefined);
      setDialog({ kind: "different", recovery: target, source: result.source, document: result.document, selection });
      return;
    }

    await prepareImport(selection, result.source, result.document, target?.row);
  }

  async function resume(row: HistoryRow) {
    const selection = begin(row.id);
    try {
      const data = await readStoryData(row.id, selection.controller.signal);
      if (!isActive(selection)) return;
      if (data.story?.generation !== row.generation) throw new StoreError("gone");
      const blob = data.source?.blob;
      const result = blob ? await readTextSource(blob, data.story.displayName) : undefined;
      if (!isActive(selection)) return;

      if (!result?.ok || result.document.id !== row.id || result.document.text.length !== data.story.textLength) {
        showRecovery(row);
        complete(selection);
        return;
      }

      const position = initialPosition(result.document, data);
      await activate(selection, {
        document: result.document, byteLength: data.story.byteLength, expected: data.story,
        createIfMissing: false, initialOffset: position.kind === "position" ? position.offset : 0,
        positionInvalid: position.kind === "invalid",
      });
    } catch (error) {
      if (isActive(selection)) {
        setError(getStoreError(error) === "gone" ? "Bản lưu đã bị xóa hoặc đã thay đổi. Hãy thử lại." : historyError(error));
        if (getStoreError(error) === "gone") void load();
        complete(selection);
      }
    }
  }

  function openHistory() {
    const selection = begin();
    void leaveCurrent(selection, async () => {
      if (!isActive(selection)) return;
      readingRef.current = null;
      setReading(null);
      focus("heading");
      complete(selection);
    });
  }

  function closeDialog() {
    if (!dialog || ("busy" in dialog && dialog.busy)) return;
    setDialog(undefined);
    if ("selection" in dialog) complete(dialog.selection);
    if ("recovery" in dialog) requestAnimationFrame(() => dialog.recovery.button.focus());
  }

  async function confirmDelete() {
    if (dialog?.kind !== "delete" || dialog.busy) return;
    const { row } = dialog.recovery;
    const index = history.items.findIndex((item) => item.id === row.id);
    const neighbor = history.items[index + 1] ?? history.items[index - 1];
    if (activeSelection.current?.target === row.id) {
      activeSelection.current.controller.abort();
      activeSelection.current = undefined;
      setBusy(undefined);
    }
    setDialog({ ...dialog, busy: true, failed: false });

    try {
      await deleteStory(row);
    } catch {
      setDialog({ ...dialog, busy: false, failed: true });
      return;
    }

    channel.current?.postMessage({ kind: "deleted", id: row.id, generation: row.generation });
    clearRecovery(row.id);
    try {
      await cleanLegacy(row.id);
      setNotice("Đã xóa truyện khỏi lịch sử.");
    } catch {
      // Cờ dọn tồn tại sau commit và được tải lại thành một thao tác thử riêng.
    }
    await load();
    setDialog(undefined);
    focus(neighbor?.id ?? "open");
  }

  async function retryCleanup(id: string) {
    try {
      await cleanLegacy(id);
      setNotice("Đã xóa tiến độ cũ.");
    } catch {
      setError("Chưa xóa được tiến độ cũ.");
    }
    await load();
    focus("open");
  }

  async function leaveDialog(tryAgain: boolean) {
    if (dialog?.kind !== "leave" || dialog.busy) return;
    const { session, selection, proceed } = dialog;

    if (tryAgain) {
      setDialog({ ...dialog, busy: true, failed: false });
      const saved = await session.flush(true);
      if (!isActive(selection)) return;
      if (!saved) {
        setDialog({ ...dialog, busy: false, failed: true });
        return;
      }
    }
    setDialog(undefined);
    await proceed();
  }


  function tryAnotherFile(choice: Extract<Dialog, { kind: "different" }>) {
    closeDialog();
    openPicker(choice.recovery.button, choice.recovery.row);
  }

  function openSeparately(choice: Extract<Dialog, { kind: "different" }>) {
    setDialog(undefined);
    setBusy({});
    void prepareImport(choice.selection, choice.source, choice.document);
  }

  return {
    fileInputRef, flushReadingRef, reading, error, notice, busy, recovery, dialog,
    history, openPicker, openFile, onFileChange, resume, openHistory, closeDialog,
    confirmDelete, retryCleanup, leaveDialog, tryAnotherFile, openSeparately,
    askDelete: (row: HistoryRow, button: HTMLButtonElement) =>
      setDialog({ kind: "delete", recovery: { row, button }, busy: false, failed: false }),
  };
}
