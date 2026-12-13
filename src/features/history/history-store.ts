import { StoreError, storeRequest, withReaderDb } from "../../shared/browser-storage/reader-db";
import { addBookmarkRecords, bookmarkRange } from "../bookmarks/bookmark-records";
import type { Bookmark } from "../bookmarks/bookmark-records";
import type { TextDocument } from "../import-text/read-text-file";
import { isValidOffset, legacyKey, parsePosition, readLegacyPosition } from "../reading-progress/reading-progress";

export type StoryKey = { id: string; generation: string };
export type Story = StoryKey & {
  version: 1;
  displayName: string;
  byteLength: number;
  textLength: number;
  lastOpenedAt: number;
  bookmarkCount: number;
};

type Source = { id: string; version: 1; blob: Blob };
type Cleanup = { id: string; version: 1; action: "migration" | "delete" };
export type HistoryRow = Story & { shortId?: string };
export type HistoryCursor = [number, string];
const storyStores = ["stories", "sources", "progress", "legacyCleanup"] as const;
const allStores = [...storyStores, "bookmarks"] as const;

export function isStoryId(value: unknown): value is string {
  return typeof value === "string" && /^sha256:[a-f0-9]{64}$/.test(value);
}

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object") throw new StoreError("invalid");
  const row = value as Record<string, unknown>;
  if (typeof row.version === "number" && row.version > 1) throw new StoreError("unsupported");
  if (row.version !== 1) throw new StoreError("invalid");
  return row;
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function asStory(value: unknown): Story {
  const row = record(value);
  if (!isStoryId(row.id) || typeof row.generation !== "string" || !row.generation ||
      typeof row.displayName !== "string" || !row.displayName ||
      !isCount(row.byteLength) || !row.byteLength || !isCount(row.textLength) ||
      !isCount(row.lastOpenedAt) || row.lastOpenedAt > 8.64e15 || !isCount(row.bookmarkCount)) {
    throw new StoreError("invalid");
  }
  return row as Story;
}

async function findStory(tx: IDBTransaction, id: string) {
  const value: unknown = await storeRequest(tx.objectStore("stories").get(id));
  return value === undefined ? null : asStory(value);
}

export async function requireStory(tx: IDBTransaction, key: StoryKey): Promise<Story> {
  const story = await findStory(tx, key.id);
  if (!story || story.generation !== key.generation) throw new StoreError("gone");
  return story;
}

function getSource(value: unknown, story: Story | null): Source | null {
  if (!story || !value) return null;

  try {
    const row = record(value);
    if (row.id === story.id && row.blob instanceof Blob && row.blob.size === story.byteLength) {
      return { id: story.id, version: 1, blob: row.blob };
    }
  } catch (error) {
    if (error instanceof StoreError && error.code === "unsupported") throw error;
  }

  return null;
}

function getCleanup(value: unknown): Cleanup {
  const row = record(value);
  if (!isStoryId(row.id) || (row.action !== "migration" && row.action !== "delete")) {
    throw new StoreError("invalid");
  }
  return { version: 1, id: row.id, action: row.action };
}

export function readHistoryPage(after?: HistoryCursor) {
  return withReaderDb(["stories", "legacyCleanup"], "readonly", async (tx) => {
    const stories = tx.objectStore("stories");
    const items: HistoryRow[] = [];
    const range = after ? IDBKeyRange.upperBound(after, true) : undefined;
    let hasMore = false;
    let invalidRows = false;

    await new Promise<void>((resolve, reject) => {
      const request = stories.index("recent").openCursor(range, "prev");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          resolve();
          return;
        }

        try {
          const story = asStory(cursor.value);
          if (items.length === 20) {
            hasMore = true;
            resolve();
            return;
          }
          items.push(story);
        } catch {
          invalidRows = true;
        }
        cursor.continue();
      };
    });

    // Tra khóa theo tên trên toàn bộ kho để tên trùng vẫn phân biệt qua nhiều trang.
    await Promise.all(items.map(async (row) => {
      const keys = await storeRequest(stories.index("name").getAllKeys(row.displayName));
      if (keys.length < 2) return;
      const hash = row.id.slice(7);
      const otherHashes = keys.filter(isStoryId).filter((id) => id !== row.id).map((id) => id.slice(7));
      let size = 8;
      while (size < hash.length && otherHashes.some((other) => other.startsWith(hash.slice(0, size)))) {
        size += 1;
      }
      row.shortId = hash.slice(0, size);
    }));

    const flags: unknown[] = after ? [] : await storeRequest(tx.objectStore("legacyCleanup").getAll());
    const cleanup: Cleanup[] = [];
    for (const flag of flags) {
      try {
        cleanup.push(getCleanup(flag));
      } catch {
        invalidRows = true;
      }
    }
    const last = items.at(-1);
    const next: HistoryCursor | undefined = hasMore && last ? [last.lastOpenedAt, last.id] : undefined;
    return { items, next, cleanup, invalidRows };
  });
}

export function readStoryData(id: string, signal?: AbortSignal) {
  return withReaderDb([...storyStores], "readonly", async (tx) => {
    const story = await findStory(tx, id);
    const source = getSource(await storeRequest(tx.objectStore("sources").get(id)), story);
    const progress: unknown = await storeRequest(tx.objectStore("progress").get(id));
    const cleanup = await storeRequest(tx.objectStore("legacyCleanup").getKey(id)) !== undefined;
    return { story, source, progress, cleanup };
  }, signal);
}

export function validateGeneration(key: StoryKey, signal?: AbortSignal) {
  return withReaderDb(["stories"], "readonly", (tx) => requireStory(tx, key), signal);
}

export type StoryData = Awaited<ReturnType<typeof readStoryData>>;

export function initialPosition(document: TextDocument, data?: StoryData) {
  if (data?.progress !== undefined) return parsePosition(document.text, data.progress);
  if (data?.cleanup) return { kind: "missing" } as const;
  return readLegacyPosition(document.id, document.text);
}

type SaveOpening = {
  document: TextDocument;
  source?: Blob;
  reuseSource?: boolean;
  offset?: number;
  bookmarks: readonly Bookmark[];
  byteLength: number;
  expected?: StoryKey;
  createIfMissing: boolean;
};

export function saveOpening(input: SaveOpening, signal: AbortSignal) {
  return withReaderDb([...allStores], "readwrite", async (tx) => {
    const { document, expected, source } = input;
    const { id } = document;
    const current = expected ? await requireStory(tx, expected) : await findStory(tx, id);
    if (!current && !input.createIfMissing) throw new StoreError("gone");

    const flags = tx.objectStore("legacyCleanup");
    const pending = await storeRequest(flags.getKey(id)) !== undefined;
    const progress = tx.objectStore("progress");
    const previous: unknown = await storeRequest(progress.get(id));
    const position = initialPosition(document, { story: current, source: null, progress: previous, cleanup: pending });
    if (position.kind === "blocked" || position.kind === "unsupported") {
      throw new StoreError(position.kind);
    }

    const now = Date.now();
    const story: Story = {
      version: 1, id, generation: current?.generation ?? crypto.randomUUID(),
      displayName: document.displayName, byteLength: input.byteLength,
      textLength: document.text.length, bookmarkCount: current?.bookmarkCount ?? 0,
      lastOpenedAt: now,
    };

    const sources = tx.objectStore("sources");
    const storedSource = getSource(await storeRequest(sources.get(id)), current);
    if (source && (!input.reuseSource || !storedSource)) {
      await storeRequest(sources.put({ version: 1, id, blob: source }));
    } else if (!storedSource) {
      throw new StoreError("gone");
    }

    // Khi thử lại trên phiên tạm, ghi neo người dùng vừa cuộn cùng giao dịch với bản sao.
    if (input.offset !== undefined && !isValidOffset(document.text, input.offset)) {
      throw new StoreError("invalid");
    }
    const offset = input.offset ?? (position.kind === "position" ? position.offset : 0);
    const migrate = !pending && previous === undefined && position.kind === "position";
    if (previous === undefined || position.kind === "invalid" || input.offset !== undefined) {
      await storeRequest(progress.put({ version: 1, id, offset, updatedAt: now }));
    }
    if (migrate) await storeRequest(flags.put({ version: 1, id, action: "migration" }));

    // Phiên tạm ghi dấu cùng với bản sao và vị trí. Nếu một phần lỗi, cả giao dịch bị hủy.
    if (input.bookmarks.some((bookmark) => !isValidOffset(document.text, bookmark.offset))) {
      throw new StoreError("invalid");
    }
    const bookmarks = tx.objectStore("bookmarks");
    const changes = await addBookmarkRecords(bookmarks, id, input.bookmarks);
    if (changes.some((change) => change.added)) {
      story.bookmarkCount = await storeRequest(bookmarks.count(bookmarkRange(id)));
    }

    await storeRequest(tx.objectStore("stories").put(story));
    return { story, position, offset, cleanup: pending || migrate, changes };
  }, signal);
}

export function writeProgress(key: StoryKey, offset: number) {
  return withReaderDb(["stories", "progress"], "readwrite", async (tx) => {
    const story = await requireStory(tx, key);
    if (!isCount(offset) || offset > story.textLength) throw new StoreError("invalid");
    const store = tx.objectStore("progress");
    const row: unknown = await storeRequest(store.get(key.id));
    if (row && typeof row === "object" && "version" in row &&
        typeof row.version === "number" && row.version > 1) throw new StoreError("unsupported");
    await storeRequest(store.put({ version: 1, id: key.id, offset, updatedAt: Date.now() }));
  });
}

export function deleteStory(key: StoryKey) {
  return withReaderDb([...allStores], "readwrite", async (tx) => {
    await requireStory(tx, key);
    const id = key.id;
    for (const name of ["stories", "sources", "progress"] as const) {
      await storeRequest(tx.objectStore(name).delete(id));
    }
    // Khóa ghép giới hạn thao tác xóa trong đúng truyện.
    await storeRequest(tx.objectStore("bookmarks").delete(bookmarkRange(id)));
    await storeRequest(tx.objectStore("legacyCleanup").put({ version: 1, id, action: "delete" }));
  });
}

export function cleanLegacy(id: string) {
  return withReaderDb(["legacyCleanup"], "readwrite", async (tx) => {
    const store = tx.objectStore("legacyCleanup");
    const value: unknown = await storeRequest(store.get(id));
    if (value === undefined) return;
    const flag = getCleanup(value);

    // Cờ đã commit ở giao dịch trước. Chỉ bỏ cờ khi xác nhận khóa cũ đã biến mất.
    const key = legacyKey(flag.id);
    try {
      localStorage.removeItem(key);
      if (localStorage.getItem(key) !== null) throw new StoreError("blocked");
    } catch {
      throw new StoreError("blocked");
    }

    await storeRequest(store.delete(id));
  });
}
