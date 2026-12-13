import { getStoreError } from "../../shared/browser-storage/reader-db";
import type { StoreErrorCode } from "../../shared/browser-storage/reader-db";
import type { Bookmark, BookmarkChange } from "../bookmarks/bookmark-records";
import { addBookmarks, deleteBookmark, readBookmarks } from "../bookmarks/bookmark-store";
import type { TextDocument } from "../import-text/read-text-file";
import { isValidOffset } from "../reading-progress/reading-progress";
import { cleanLegacy, saveOpening, writeProgress } from "./history-store";
import type { StoryKey } from "./history-store";

export type PreparedReading = {
  document: TextDocument;
  initialOffset: number;
  positionInvalid: boolean;
  byteLength: number;
  source?: Blob;
  reuseSource?: boolean;
  expected?: StoryKey;
  createIfMissing: boolean;
};

type AddResult = "saved" | "duplicate" | "temporary" | "gone";
type PendingBookmark = { bookmark: Bookmark; result?: "saved" | "duplicate" };
type VisibleBookmark = Bookmark & { temporary: boolean };

export class ReadingSession {
  readonly document: TextDocument;
  readonly openingId = new AbortController();
  key: StoryKey | undefined;
  initialOffset: number;
  positionInvalid: boolean;
  stored = false;
  lost = false;
  private readingWarning: { phase: "opening" | "progress"; code: StoreErrorCode } | undefined;
  private bookmarkFailure: StoreErrorCode | undefined;
  bookmarks: Bookmark[] | undefined;
  bookmarkReadFailed = false;
  bookmarkRevision = 0;
  private visibleCache: VisibleBookmark[] | undefined;
  private readonly pendingBookmarks = new Map<number, PendingBookmark>();
  private prepared: PreparedReading | undefined;
  private pending: number | undefined;
  private savedOffset: number;
  private current: Promise<boolean> | undefined;
  private changedByReader = false;

  constructor(
    prepared: PreparedReading,
    private readonly changed: () => void,
    private readonly onStored: () => void,
    private readonly onBookmarksChanged: (key: StoryKey) => void,
  ) {
    this.prepared = prepared;
    this.document = prepared.document;
    this.key = prepared.expected;
    this.initialOffset = prepared.initialOffset;
    this.savedOffset = prepared.initialOffset;
    this.positionInvalid = prepared.positionInvalid;
  }

  get warning() {
    return this.readingWarning ?? (this.bookmarkFailure
      ? { phase: "bookmarks" as const, code: this.bookmarkFailure }
      : undefined);
  }

  get visibleBookmarks(): VisibleBookmark[] {
    if (this.visibleCache) return this.visibleCache;
    const entries = new Map(
      this.bookmarks?.map((bookmark) => [bookmark.offset, { ...bookmark, temporary: false }]),
    );
    for (const { bookmark } of this.pendingBookmarks.values()) {
      if (!entries.has(bookmark.offset)) entries.set(bookmark.offset, { ...bookmark, temporary: true });
    }
    this.visibleCache = Array.from(entries.values()).sort((left, right) => left.offset - right.offset);
    return this.visibleCache;
  }

  get hasTemporaryBookmarks() {
    return this.pendingBookmarks.size > 0;
  }

  refreshBookmarks = () => {
    this.bookmarkRevision += 1;
    this.changed();
  };

  async loadBookmarks(signal: AbortSignal) {
    const key = this.key;
    if (!key || this.lost || signal.aborted) return;

    const revision = this.bookmarkRevision;
    const isCurrent = () => !signal.aborted && this.key === key &&
      !this.lost && this.bookmarkRevision === revision;

    try {
      const bookmarks = await readBookmarks(key, signal);
      if (!isCurrent()) return;
      this.bookmarks = bookmarks;
      this.visibleCache = undefined;
      this.bookmarkReadFailed = false;
    } catch (error) {
      if (!isCurrent()) return;
      if (getStoreError(error) === "gone") {
        this.lose();
        return;
      }
      this.bookmarkReadFailed = true;
    }
    this.changed();
  }

  async addBookmark(offset: number): Promise<AddResult> {
    if (this.lost || !isValidOffset(this.document.text, offset)) return "gone";
    if (this.pendingBookmarks.has(offset)) return "duplicate";

    const entry: PendingBookmark = { bookmark: { version: 1, offset, createdAt: Date.now() } };
    this.pendingBookmarks.set(offset, entry);
    this.visibleCache = undefined;
    this.changed();
    await this.flush();

    if (this.lost) return "gone";
    return entry.result ?? "temporary";
  }

  async removeBookmark(offset: number) {
    if (this.current) await this.current;
    if (this.lost) return false;

    if (this.pendingBookmarks.delete(offset)) {
      this.visibleCache = undefined;
      if (!this.hasTemporaryBookmarks) this.bookmarkFailure = undefined;
      this.changed();
      return true;
    }

    if (!this.key) return false;
    const key = this.key;

    try {
      await deleteBookmark(key, offset);
      if (this.lost) return false;
      this.bookmarks = this.bookmarks?.filter((bookmark) => bookmark.offset !== offset);
      this.visibleCache = undefined;
      this.refreshBookmarks();
      this.onBookmarksChanged(key);
      return true;
    } catch (error) {
      if (getStoreError(error) === "gone") this.lose();
      return false;
    }
  }

  sample = (offset: number) => {
    if (this.lost) return;
    this.changedByReader = true;
    this.pending = offset;
    if (!this.readingWarning) void this.flush();
  };

  lose = () => {
    if (this.lost) return;
    this.lost = true;
    this.openingId.abort();
    this.prepared = undefined;
    this.pending = undefined;
    this.pendingBookmarks.clear();
    this.bookmarks = undefined;
    this.visibleCache = undefined;
    this.bookmarkReadFailed = false;
    this.readingWarning = undefined;
    this.bookmarkFailure = undefined;
    this.changed();
  };

  flush(retry = false): Promise<boolean> {
    if (this.lost) return Promise.resolve(true);
    if (this.current) return this.current.then((ok) => this.flushAfterCurrent(ok, retry));
    if (this.readingWarning && !retry) return Promise.resolve(false);

    this.current = this.persist(retry).finally(() => {
      this.current = undefined;
      this.changed();
    });
    return this.current;
  }

  private flushAfterCurrent(ok: boolean, retry: boolean): Promise<boolean> | boolean {
    if (this.lost) return true;
    if (this.readingWarning && !retry) return false;
    if (this.prepared || this.pending !== undefined || this.canWriteBookmarks(retry)) return this.flush(retry);
    return ok && !this.hasTemporaryBookmarks;
  }

  private canWriteBookmarks(retry: boolean) {
    return this.hasTemporaryBookmarks && (!this.bookmarkFailure || retry);
  }

  private bookmarkBatch() {
    return Array.from(this.pendingBookmarks.values(), (entry) => entry.bookmark);
  }

  private acceptBookmarks(changes: BookmarkChange[], key: StoryKey) {
    if (!changes.length) return;
    const known = this.bookmarks && new Map(this.bookmarks.map((bookmark) => [bookmark.offset, bookmark]));
    for (const { bookmark, added } of changes) {
      const entry = this.pendingBookmarks.get(bookmark.offset);
      if (entry) entry.result = added ? "saved" : "duplicate";
      this.pendingBookmarks.delete(bookmark.offset);
      known?.set(bookmark.offset, bookmark);
    }
    if (known) this.bookmarks = Array.from(known.values());
    this.visibleCache = undefined;
    this.bookmarkFailure = undefined;
    this.refreshBookmarks();
    if (changes.some((change) => change.added)) this.onBookmarksChanged(key);
  }

  private async persist(retry: boolean): Promise<boolean> {
    if (!this.prepared && this.pending === undefined && !this.canWriteBookmarks(retry)) {
      return !this.hasTemporaryBookmarks;
    }

    this.readingWarning = undefined;
    this.changed();
    let phase: "opening" | "progress" = "opening";

    try {
      if (this.prepared) {
        const offset = this.pending;
        const bookmarks = this.bookmarkBatch();
        const result = await saveOpening({ ...this.prepared, offset, bookmarks }, this.openingId.signal);
        if (this.lost) return true;
        this.prepared = undefined;
        this.key = { id: result.story.id, generation: result.story.generation };
        this.stored = true;
        if (result.position.kind === "invalid" && !this.changedByReader) this.positionInvalid = true;
        this.savedOffset = result.offset;
        if (this.pending === offset) this.pending = undefined;
        // Khi vừa đọc lại được khóa cũ, ưu tiên vị trí người dùng đã cuộn trong phiên tạm.
        if (!this.changedByReader) this.initialOffset = result.offset;
        this.acceptBookmarks(result.changes, this.key);
        this.onStored();

        if (result.cleanup) {
          void cleanLegacy(result.story.id).then(this.onStored, this.onStored);
        }
      }

      let tryBookmarks = this.canWriteBookmarks(retry);
      while (this.key && !this.lost && (this.pending !== undefined || tryBookmarks)) {
        phase = "progress";
        const offset = this.pending;
        if (offset !== undefined && offset !== this.savedOffset) {
          await writeProgress(this.key, offset);
          this.savedOffset = offset;
        }
        if (this.pending === offset) this.pending = undefined;
        if (this.lost || !tryBookmarks) continue;

        // Lỗi ghi dấu không chặn lần ghi tiến độ tự động sau đó.
        try {
          const changes = await addBookmarks(this.key, this.document.text, this.bookmarkBatch());
          if (!this.lost) this.acceptBookmarks(changes, this.key);
          tryBookmarks = this.canWriteBookmarks(retry);
        } catch (error) {
          const code = getStoreError(error);
          if (this.lost || code === "gone") {
            this.lose();
            return true;
          }
          this.bookmarkFailure = code;
          tryBookmarks = false;
        }
      }
      return !this.hasTemporaryBookmarks;
    } catch (error) {
      if (this.lost || getStoreError(error) === "gone") {
        this.lose();
        return true;
      }
      this.readingWarning = { phase, code: getStoreError(error) };
      return false;
    }
  }
}
