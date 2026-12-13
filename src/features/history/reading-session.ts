import { getStoreError } from "../../shared/browser-storage/reader-db";
import type { StoreErrorCode } from "../../shared/browser-storage/reader-db";
import type { TextDocument } from "../import-text/read-text-file";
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

export class ReadingSession {
  readonly document: TextDocument;
  readonly openingId = new AbortController();
  key: StoryKey | undefined;
  initialOffset: number;
  positionInvalid: boolean;
  stored = false;
  lost = false;
  warning: { phase: "opening" | "progress"; code: StoreErrorCode } | undefined;
  private prepared: PreparedReading | undefined;
  private pending: number | undefined;
  private savedOffset: number;
  private current: Promise<boolean> | undefined;
  private changedByReader = false;

  constructor(
    prepared: PreparedReading,
    private readonly changed: () => void,
    private readonly onStored: () => void,
  ) {
    this.prepared = prepared;
    this.document = prepared.document;
    this.key = prepared.expected;
    this.initialOffset = prepared.initialOffset;
    this.savedOffset = prepared.initialOffset;
    this.positionInvalid = prepared.positionInvalid;
  }

  sample = (offset: number) => {
    if (this.lost) return;
    this.changedByReader = true;
    this.pending = offset;
    if (!this.warning) void this.flush();
  };

  lose = () => {
    if (this.lost) return;
    this.lost = true;
    this.openingId.abort();
    this.prepared = undefined;
    this.pending = undefined;
    this.warning = undefined;
    this.changed();
  };

  flush(retry = false): Promise<boolean> {
    if (this.lost) return Promise.resolve(true);
    if (this.current) return this.current.then((ok) => ok || retry ? this.flushAfterCurrent(ok, retry) : false);
    if (this.warning && !retry) return Promise.resolve(false);

    this.current = this.persist().finally(() => {
      this.current = undefined;
      this.changed();
    });
    return this.current;
  }

  private flushAfterCurrent(ok: boolean, retry: boolean): Promise<boolean> | boolean {
    if (this.lost) return true;
    if (!ok && !retry) return false;
    if (this.prepared || this.pending !== undefined) return this.flush(retry);
    return ok;
  }

  private async persist(): Promise<boolean> {
    if (!this.prepared && this.pending === undefined) return true;

    this.warning = undefined;
    this.changed();
    let phase: "opening" | "progress" = "opening";

    try {
      if (this.prepared) {
        const offset = this.pending;
        const result = await saveOpening({ ...this.prepared, offset }, this.openingId.signal);
        if (this.lost) return true;
        this.prepared = undefined;
        this.key = { id: result.story.id, generation: result.story.generation };
        this.stored = true;
        if (result.position.kind === "invalid" && !this.changedByReader) this.positionInvalid = true;
        this.savedOffset = result.offset;
        if (this.pending === offset) this.pending = undefined;
        // Khi vừa đọc lại được khóa cũ, ưu tiên vị trí người dùng đã cuộn trong phiên tạm.
        if (!this.changedByReader) this.initialOffset = result.offset;
        this.onStored();

        if (result.cleanup) {
          void cleanLegacy(result.story.id).then(this.onStored, this.onStored);
        }
      }

      phase = "progress";

      // Giữ mỗi offset trong chính lượt ghi của nó. Offset mới hơn có thể đến trong lúc đợi commit.
      while (this.pending !== undefined && this.key && !this.lost) {
        const offset = this.pending;
        if (offset !== this.savedOffset) {
          await writeProgress(this.key, offset);
          this.savedOffset = offset;
        }
        if (this.pending === offset) this.pending = undefined;
      }
      return true;
    } catch (error) {
      if (this.lost || getStoreError(error) === "gone") {
        this.lose();
        return true;
      }
      this.warning = { phase, code: getStoreError(error) };
      return false;
    }
  }
}
